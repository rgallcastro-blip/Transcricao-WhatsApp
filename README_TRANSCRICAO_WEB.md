# Serviço de Transcrição na Web (gratuito)

Este serviço separa o processamento pesado do Whisper do seu computador. O bot WhatsApp continua rodando localmente, mas envia os áudios por HTTP para este serviço rodando na nuvem.

## Opção gratuita: Render.com

1. Crie uma conta em https://render.com
2. Crie um novo **Web Service**
3. Conecte seu repositório GitHub (ou faça upload dos arquivos)
4. Configure:
   - **Runtime**: Python 3
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn servico_transcricao:app`
   - **Instância**: Free (0.5 GB RAM)

> O plano gratuito do Render hiberna o serviço após 15 min sem uso. A primeira requisição pode demorar ~30s para "acordar".

## Arquivos necessários no deploy

- `servico_transcricao.py` — o serviço Flask com Whisper
- `requirements.txt` — dependências Python

## Configurar no bot (index.js)

Depois de deployar, pegue a URL do serviço (ex: `https://meu-servico.onrender.com`) e cole no `index.js`:

```javascript
const SERVICO_TRANSCRICAO_URL = 'https://seu-servico.onrender.com';
```

## Testar localmente (opcional)

```bash
pip install -r requirements.txt
python servico_transcricao.py
```

O serviço ficará disponível em `http://localhost:5000/transcrever`

## Vantagens

- ✅ Seu computador não trava mais ao receber áudio
- ✅ Whisper roda na nuvem (mais preciso, modelo medium)
- ✅ Gratuito no Render.com
- ✅ Bot WhatsApp continua local (precisa do navegador para QR code)

## Limitações do plano gratuito

- O serviço hiberna após inatividade (primeira requisição é lenta)
- Limite de uso mensal do Render
- Áudio precisa ser enviado via HTTP (usa internet)
