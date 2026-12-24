import sys
import os
import subprocess
import whisper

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
    except (subprocess.CalledProcessError, FileNotFoundError):
        # Se ffmpeg não estiver disponível, usa o arquivo original
        return caminho_entrada

def main():
    if len(sys.argv) < 2:
        print("Uso: python transcrever.py <caminho_arquivo>", file=sys.stderr)
        sys.exit(1)

    caminho = sys.argv[1]

    # Pré-processa o áudio (converte para WAV 16kHz mono se ffmpeg estiver disponível)
    caminho_processado = converter_para_wav(caminho)

    # Carrega o modelo "medium" (melhor precisão que "small")
    # Opções: tiny, base, small, medium, large
    model = whisper.load_model("medium")

    result = model.transcribe(
        caminho_processado,
        language="pt",
        temperature=0,          # resultado mais determinístico (menos variações)
        condition_on_previous_text=False  # evita repetição de frases anteriores
    )
    print(result["text"].strip())

    # Remove o arquivo convertido temporário (se diferente do original)
    if caminho_processado != caminho and os.path.exists(caminho_processado):
        try:
            os.remove(caminho_processado)
        except OSError:
            pass

if __name__ == "__main__":
    main()
