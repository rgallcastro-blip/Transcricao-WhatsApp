import os
import subprocess
import tempfile
from flask import Flask, request, jsonify
from faster_whisper import WhisperModel

app = Flask(__name__)

# Carrega o modelo uma única vez ao iniciar o servidor
# compute_type="int8" reduz o uso de RAM com perda mínima de qualidade
MODELO = WhisperModel("base", device="cpu", compute_type="int8")


def converter_para_wav(caminho_entrada):
    """Converte o áudio para WAV 16kHz mono, ideal para o Whisper."""
    caminho_saida = os.path.splitext(caminho_entrada)[0] + "_converted.wav"
    try:
        subprocess.run([
            "ffmpeg", "-y",
            "-i", caminho_entrada,
            "-ar", "16000",
            "-ac", "1",
            "-c:a", "pcm_s16le",
            caminho_saida
        ], check=True, capture_output=True)
        return caminho_saida
    except (subprocess.CalledProcessError, FileNotFoundError) as e:
        # Se o ffmpeg não estiver disponível, prossegue com o arquivo original
        print(f"[AVISO] ffmpeg não disponível, usando arquivo original: {e}")
        return caminho_entrada


@app.route("/transcrever", methods=["POST"])
def transcrever():
    if "audio" not in request.files:
        return jsonify({"erro": "Nenhum arquivo de áudio enviado"}), 400

    arquivo = request.files["audio"]
    if arquivo.filename == "":
        return jsonify({"erro": "Nome de arquivo inválido"}), 400

    caminho_tmp = None
    try:
        # Salva o arquivo recebido temporariamente
        with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(arquivo.filename)[1]) as tmp:
            arquivo.save(tmp.name)
            caminho_tmp = tmp.name

        # Pré-processa o áudio
        caminho_processado = converter_para_wav(caminho_tmp)

        # Transcreve com faster-whisper (retorna gerador de segmentos)
        segmentos, _ = MODELO.transcribe(
            caminho_processado,
            language="pt",
            temperature=0,
            condition_on_previous_text=False
        )
        texto = "".join(segment.text for segment in segmentos).strip()

        return jsonify({"texto": texto})

    except Exception as e:
        return jsonify({"erro": str(e)}), 500

    finally:
        # Limpa arquivos temporários
        for caminho in [caminho_tmp]:
            try:
                if caminho and os.path.exists(caminho):
                    os.remove(caminho)
            except (OSError, TypeError):
                pass
        if caminho_tmp:
            caminho_conv = os.path.splitext(caminho_tmp)[0] + "_converted.wav"
            try:
                if os.path.exists(caminho_conv):
                    os.remove(caminho_conv)
            except OSError:
                pass


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
