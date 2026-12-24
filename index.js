const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const http = require('http');
const util = require('util');
const execFilePromise = util.promisify(execFile);

// ==================== CONFIGURAÇÃO ====================

// Horário de almoço (24h) - pode ser configurado via dashboard
let HORARIO_ALMOCO_INICIO = 12; // hora de início
let HORARIO_ALMOCO_INICIO_MIN = 0; // minuto de início
let HORARIO_ALMOCO_FIM = 13;    // hora de término
let HORARIO_ALMOCO_FIM_MIN = 0; // minuto de término

// Mensagem de resposta automática do almoço
const MENSAGEM_ALMOCO =
  'Estou no horário de almoço. Deixe sua solicitação aqui ou ligue para o número da loja: (24)2244-8620';

// CONTATO QUE RECEBE AS TRANSCRIÇÕES
// Coloque aqui o número (com DDI+DDD, sem símbolos) que deve receber as transcrições de áudio.
// Exemplo: '5511999999999'
const CONTATO_TRANSCRICAO = '5524993278283';

// URL do serviço de transcrição local (rodando na mesma máquina)
// Deixe em branco para desabilitar a transcrição remota.
const SERVICO_TRANSCRICAO_URL = 'http://localhost:5000';

// Controle de transcrição via dashboard
let transcricaoHabilitada = true;

// Pasta para salvar áudios temporários
const AUDIO_TEMP_DIR = path.join(__dirname, 'audios_temp');

// ======================================================

// Cria a pasta de áudios temporários se não existir
if (!fs.existsSync(AUDIO_TEMP_DIR)) {
  fs.mkdirSync(AUDIO_TEMP_DIR, { recursive: true });
}

// ==================== DASHBOARD (status/logs via HTTP) ====================
const DASHBOARD_PORT = 3000;
const LOGS_MAX = 200;
const logs = [];

function log(evento, dados) {
  const entrada = {
    tempo: new Date().toLocaleString('pt-BR'),
    evento,
    dados: dados !== undefined ? String(dados) : ''
  };
  logs.push(entrada);
  if (logs.length > LOGS_MAX) logs.shift();
  console.log(`[${entrada.tempo}] ${evento}: ${entrada.dados}`);
}

function estatisticas() {
  const total = logs.length;
  const mensagens = logs.filter(l => l.evento === 'MSG_RECEBIDA').length;
  const audios = logs.filter(l => l.evento === 'AUDIO_PROCESSADO').length;
  const erros = logs.filter(l => l.evento === 'ERRO').length;
  const ultimo = logs.length ? logs[logs.length - 1] : null;
  return { total, mensagens, audios, erros, ultimo };
}

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  const method = req.method || 'GET';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');

  if (url === '/api/logs') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ logs, stats: estatisticas() }));
    return;
  }

  if (url === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      transcricaoHabilitada,
      servicoUrl: SERVICO_TRANSCRICAO_URL,
      almocoHabilitado: true,
      inicioHora: HORARIO_ALMOCO_INICIO,
      inicioMin: HORARIO_ALMOCO_INICIO_MIN,
      fimHora: HORARIO_ALMOCO_FIM,
      fimMin: HORARIO_ALMOCO_FIM_MIN
    }));
    return;
  }

  if (url === '/api/toggle-transcricao') {
    transcricaoHabilitada = !transcricaoHabilitada;
    log('SISTEMA', `Transcrição ${transcricaoHabilitada ? 'habilitada' : 'desabilitada'} via dashboard`);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ transcricaoHabilitada }));
    return;
  }

  if (url === '/api/config-almoco' && method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const dados = JSON.parse(body);
        HORARIO_ALMOCO_INICIO = parseInt(dados.inicioHora) || 12;
        HORARIO_ALMOCO_INICIO_MIN = parseInt(dados.inicioMin) || 0;
        HORARIO_ALMOCO_FIM = parseInt(dados.fimHora) || 13;
        HORARIO_ALMOCO_FIM_MIN = parseInt(dados.fimMin) || 0;
        log('SISTEMA', `Horário de almoço atualizado: ${HORARIO_ALMOCO_INICIO}:${String(HORARIO_ALMOCO_INICIO_MIN).padStart(2,'0')} às ${HORARIO_ALMOCO_FIM}:${String(HORARIO_ALMOCO_FIM_MIN).padStart(2,'0')}`);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ erro: 'Dados inválidos' }));
      }
    });
    return;
  }

  if (url === '/') {
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Dashboard - Bot WhatsApp</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #f4f6f8; color: #333; padding: 20px; }
  .container { max-width: 1100px; margin: 0 auto; }
  header { background: #075E54; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; margin-bottom: 20px; }
  header h1 { font-size: 24px; }
  header p { opacity: 0.9; font-size: 14px; margin-top: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 20px; }
  .card { background: #fff; border-radius: 8px; padding: 16px 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.06); }
  .card h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; color: #666; margin-bottom: 8px; }
  .card .valor { font-size: 32px; font-weight: 700; color: #075E54; }
  .card .label { font-size: 14px; color: #555; margin-top: 4px; }
  .logs { background: #fff; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.06); overflow: hidden; }
  .logs-header { background: #f0f2f5; padding: 12px 20px; font-weight: 700; font-size: 14px; color: #333; border-bottom: 1px solid #e5e7eb; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 10px 20px; text-align: left; border-bottom: 1px solid #f1f3f5; }
  th { background: #f9fafb; font-weight: 700; color: #666; text-transform: uppercase; font-size: 11px; letter-spacing: 0.4px; }
  tr:hover { background: #f9fafb; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
  .badge-ok { background: #e7f9ed; color: #1b7a3d; }
  .badge-erro { background: #fdecea; color: #c0392b; }
  .badge-info { background: #e8f0fe; color: #1565c0; }
  .btn { display: inline-block; margin-top: 16px; padding: 10px 18px; background: #075E54; color: #fff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px; }
  .btn:hover { background: #054d44; }
  .atualizado { font-size: 12px; color: #666; margin-top: 8px; }
</style>
</head>
<body>
<div class="container">
  <header>
    <h1>&#128222; Dashboard - Bot WhatsApp</h1>
    <p>Status, logs e estatísticas do bot de transcrição de áudio</p>
  </header>

  <div class="grid">
    <div class="card">
      <h3>Total de eventos</h3>
      <div class="valor" id="stat-total">-</div>
      <div class="label">Linhas de log capturadas</div>
    </div>
    <div class="card">
      <h3>Mensagens recebidas</h3>
      <div class="valor" id="stat-mensagens">-</div>
      <div class="label">Mensagens privadas do WhatsApp</div>
    </div>
    <div class="card">
      <h3>Áudios processados</h3>
      <div class="valor" id="stat-audios">-</div>
      <div class="label">Áudios transcritos com Whisper</div>
    </div>
    <div class="card">
      <h3>Erros</h3>
      <div class="valor" id="stat-erros">-</div>
      <div class="label">Falhas registradas</div>
    </div>
  </div>

  <div class="card">
    <h3>Controle de Transcrição</h3>
    <div id="status-transcricao" class="valor">Carregando...</div>
    <div class="label" id="label-transcricao">Serviço: <span id="servico-url">-</span></div>
    <button class="btn" id="btn-toggle-transcricao">Alternar transcrição</button>
  </div>

  <div class="card">
    <h3>Horário de Almoço</h3>
    <div id="status-almoco" class="valor">Carregando...</div>
    <div class="label">Início: <input type="time" id="almoco-inicio"></div>
    <div class="label">Término: <input type="time" id="almoco-fim"></div>
    <button class="btn" id="btn-salvar-almoco">Salvar horário</button>
  </div>

  <div class="logs">
    <div class="logs-header">
      Logs em tempo real
      <span style="float:right;font-weight:normal;font-size:12px;color:#666;">Última atualização: <span id="hora">-</span></span>
    </div>
    <table>
      <thead>
        <tr><th style="width:16%">Horário</th><th style="width:22%">Evento</th><th>Detalhes</th></tr>
      </thead>
      <tbody id="corpo-logs"></tbody>
    </table>
  </div>
  <div class="atualizado" id="rodape">Iniciando dashboard...</div>
</div>

<script>
async function atualizar() {
  try {
    const rLogs = await fetch('/api/logs');
    const dLogs = await rLogs.json();
    document.getElementById('stat-total').textContent = dLogs.stats.total;
    document.getElementById('stat-mensagens').textContent = dLogs.stats.mensagens;
    document.getElementById('stat-audios').textContent = dLogs.stats.audios;
    document.getElementById('stat-erros').textContent = dLogs.stats.erros;
    const corpo = document.getElementById('corpo-logs');
    corpo.innerHTML = '';
    for (const l of dLogs.logs.slice().reverse()) {
      const cls = l.evento === 'ERRO' ? 'badge-erro' : (l.evento === 'AUDIO_PROCESSADO' ? 'badge-ok' : 'badge-info');
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + l.tempo + '</td>' +
        '<td><span class="badge ' + cls + '">' + l.evento + '</span></td>' +
        '<td>' + (l.dados || '-') + '</td>';
      corpo.appendChild(tr);
    }

    const rStatus = await fetch('/api/status');
    const dStatus = await rStatus.json();
    const elStatus = document.getElementById('status-transcricao');
    const elBtn = document.getElementById('btn-toggle-transcricao');
    const elUrl = document.getElementById('servico-url');
    elStatus.textContent = dStatus.transcricaoHabilitada ? 'HABILITADA' : 'DESABILITADA';
    elStatus.className = 'valor ' + (dStatus.transcricaoHabilitada ? 'badge-ok' : 'badge-erro');
    elBtn.textContent = dStatus.transcricaoHabilitada ? 'Desabilitar transcrição' : 'Habilitar transcrição';
    elUrl.textContent = dStatus.servicoUrl || '(não configurado)';
    elBtn.style.background = dStatus.transcricaoHabilitada ? '#c0392b' : '#1b7a3d';

    const elAlmoco = document.getElementById('status-almoco');
    elAlmoco.textContent = 'ATIVO';
    elAlmoco.className = 'valor badge-ok';

    document.getElementById('almoco-inicio').value = (dStatus.inicioHora || 12).toString().padStart(2,'0') + ':' + (dStatus.inicioMin || 0).toString().padStart(2,'0');
    document.getElementById('almoco-fim').value = (dStatus.fimHora || 13).toString().padStart(2,'0') + ':' + (dStatus.fimMin || 0).toString().padStart(2,'0');

    document.getElementById('hora').textContent = new Date().toLocaleTimeString('pt-BR');
    document.getElementById('rodape').textContent = 'Última atualização: ' + new Date().toLocaleString('pt-BR');
  } catch (e) {
    document.getElementById('rodape').textContent = 'Erro ao carregar logs: ' + e.message;
  }
}

document.getElementById('btn-toggle-transcricao').addEventListener('click', async () => {
  await fetch('/api/toggle-transcricao', { method: 'POST' });
});

document.getElementById('btn-salvar-almoco').addEventListener('click', async () => {
  const inicio = document.getElementById('almoco-inicio').value;
  const fim = document.getElementById('almoco-fim').value;
  const [ih, im] = inicio.split(':').map(Number);
  const [fh, fm] = fim.split(':').map(Number);
  await fetch('/api/config-almoco', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inicioHora: ih, inicioMin: im, fimHora: fh, fimMin: fm })
  });
});

setInterval(atualizar, 3000);
atualizar();
</script>
</body>
</html>`;
    res.writeHead(200);
    res.end(html);
    return;
  }

  res.writeHead(404);
  res.end('Não encontrado');
});

server.listen(DASHBOARD_PORT, () => {
  console.log(`Dashboard disponível em http://localhost:${DASHBOARD_PORT}`);
});

log('SISTEMA', `Bot iniciado. Acesse o dashboard em http://localhost:${DASHBOARD_PORT}`);

// Inicializa o cliente do WhatsApp
const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: false,
    executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  }
});

// Evento: QR code para autenticação
client.on('qr', (qr) => {
  console.log('\n=== ESCANEIE O QR CODE ABAIXO COM O WHATSAPP ===');
  qrcode.generate(qr, { small: true });
  console.log('=============================================\n');
  log('QR_CODE', 'Aguardando escaneio do QR code no WhatsApp');
});

// Evento: cliente autenticado
client.on('authenticated', () => {
  console.log('Autenticado com sucesso!');
  log('AUTENTICADO', 'Sessão do WhatsApp restaurada com sucesso');
});

// Marca o momento exato em que o bot ficou online.
// Mensagens mais antigas que isso (pendentes enquanto o bot estava offline)
// serão ignoradas na resposta automática de almoço.
let BOT_START_TIME = null;

// Evento: cliente pronto
client.on('ready', () => {
  console.log('Cliente WhatsApp pronto! Bot ativo.');
  const iniMinStr = String(HORARIO_ALMOCO_INICIO_MIN).padStart(2, '0');
  const fimMinStr = String(HORARIO_ALMOCO_FIM_MIN).padStart(2, '0');
  console.log(`Horário de almoço: ${HORARIO_ALMOCO_INICIO}:${iniMinStr} às ${HORARIO_ALMOCO_FIM}:${fimMinStr}`);
  console.log(`Contato para transcrições: ${CONTATO_TRANSCRICAO}`);
  console.log('Transcrição de áudio: via Whisper local (gratuita)');
  console.log('Aguardando mensagens...\n');
  BOT_START_TIME = new Date();
  log('READY', `Bot WhatsApp online e aguardando mensagens (a partir de ${BOT_START_TIME.toLocaleString('pt-BR')})`);
});

// Verifica se está dentro do horário de almoço
function estaNoHorarioDeAlmoco() {
  const agora = new Date();
  const hora = agora.getHours();
  const minuto = agora.getMinutes();
  const minutosAgora = hora * 60 + minuto;
  const inicioMinutos = HORARIO_ALMOCO_INICIO * 60 + HORARIO_ALMOCO_INICIO_MIN;
  const fimMinutos = HORARIO_ALMOCO_FIM * 60 + HORARIO_ALMOCO_FIM_MIN;
  return minutosAgora >= inicioMinutos && minutosAgora < fimMinutos;
}

// Formata telefone para o formato do WhatsApp
function formatarTelefone(telefone) {
  let num = telefone.replace(/\D/g, '');
  if (!num.endsWith('@c.us')) {
    num = num + '@c.us';
  }
  return num;
}

// Transcreve áudio enviando para o serviço web (não consome CPU/RAM local)
async function transcreverAudioRemoto(caminhoArquivo) {
  if (!transcricaoHabilitada) {
    log('SISTEMA', 'Transcrição desabilitada via dashboard');
    return null;
  }

  if (!SERVICO_TRANSCRICAO_URL) {
    console.warn('[AVISO] SERVICO_TRANSCRICAO_URL não configurado. Transcrição indisponível.');
    return null;
  }

  try {
    const buffer = fs.readFileSync(caminhoArquivo);
    const blob = new Blob([buffer], { type: 'audio/ogg' });

    const formData = new FormData();
    formData.append('audio', blob, 'audio.ogg');

    const resposta = await fetch(`${SERVICO_TRANSCRICAO_URL}/transcrever`, {
      method: 'POST',
      body: formData
    });

    if (!resposta.ok) {
      let detalheErro = '';
      try {
        const erroJson = await resposta.json();
        detalheErro = ` - ${erroJson.erro || ''}`;
      } catch (_) {}
      console.error(`[ERRO] Serviço de transcrição respondeu ${resposta.status}${detalheErro}`);
      return null;
    }

    const dados = await resposta.json();
    return dados.texto || null;
  } catch (err) {
    console.error('[ERRO] Falha ao enviar áudio para transcrição remota:', err.message);
    return null;
  }
}

// Evento: mensagem recebida
client.on('message', async (msg) => {
  // Ignora mensagens de grupos
  if (msg.isGroupMsg) {
    return;
  }

  // Ignora mensagens próprias
  if (msg.fromMe) {
    return;
  }

  // Ignora mensagens que chegaram antes do bot ficar online
  // (evita disparar resposta para mensagens pendentes enquanto o bot estava offline)
  if (BOT_START_TIME && msg.timestamp) {
    const msgTime = new Date(msg.timestamp * 1000); // whatsapp-web.js usa timestamp em segundos
    if (msgTime < BOT_START_TIME) {
      return;
    }
  }

  // --- 1. Auto-resposta de horário de almoço ---
  if (estaNoHorarioDeAlmoco()) {
    try {
      await client.sendMessage(msg.from, MENSAGEM_ALMOCO);
      console.log(`[${new Date().toLocaleTimeString()}] Resposta de almoço enviada para ${msg.from}`);
      log('ALMOCO_RESPONDIDO', `Resposta automática de almoço enviada para ${msg.from}`);
    } catch (err) {
      console.error(`[ERRO] Falha ao responder almoço ${msg.from}: ${err.message}`);
      log('ERRO', `Falha ao responder almoço ${msg.from}: ${err.message}`);
    }
  }

  log('MSG_RECEBIDA', `type=${msg.type} from=${msg.from} fromMe=${msg.fromMe} isGroup=${msg.isGroupMsg}`);

  // --- 2. Transcrição de áudio ---
  if (msg.type === 'audio' || msg.type === 'voice' || msg.type === 'ptt') {
    try {
      console.log(`[${new Date().toLocaleTimeString()}] Áudio recebido de ${msg.from}, baixando...`);

      const media = await msg.downloadMedia();
      if (!media || !media.data) {
        console.log(`[ERRO] Não foi possível baixar o áudio de ${msg.from} (media=${!!media}, data=${media ? !!media.data : 'N/A'})`);
        log('ERRO', `Não foi possível baixar o áudio de ${msg.from}`);
        return;
      }

      // Decodifica base64 e salva arquivo (mantém para possível reuso)
      const buffer = Buffer.from(media.data, 'base64');
      const extensao = media.mimetype.includes('ogg') ? '.ogg' : '.mp3';
      const caminhoArquivo = path.join(AUDIO_TEMP_DIR, `audio_${Date.now()}${extensao}`);
      fs.writeFileSync(caminhoArquivo, buffer);
      console.log(`[${new Date().toLocaleTimeString()}] Áudio salvo em: ${caminhoArquivo}`);

      // Transcreve via serviço web (não consome CPU/RAM local)
      const texto = await transcreverAudioRemoto(caminhoArquivo);

      // Mantém o arquivo salvo (não remove mais)

      if (texto) {
        // Obtém o nome do contato (fallback para o número se não houver)
        let nomeRemetente = msg.from.split('@')[0];
        try {
          const contato = await msg.getContact();
          if (contato.name && contato.name.trim() !== '') {
            nomeRemetente = contato.name;
          } else if (contato.pushname && contato.pushname.trim() !== '') {
            nomeRemetente = contato.pushname;
          }
        } catch (_) {
          // Mantém o número como fallback
        }

        const respostaTranscricao = `📝 *Áudio transcrito:*\n\nDe: ${nomeRemetente} (${msg.from.split('@')[0]})\n\n${texto}`;

        // Envia para o contato configurado
        const chatId = formatarTelefone(CONTATO_TRANSCRICAO);
        await client.sendMessage(chatId, respostaTranscricao);

        console.log(`[${new Date().toLocaleTimeString()}] Transcrição enviada para ${CONTATO_TRANSCRICAO}: "${texto}"`);
        log('AUDIO_PROCESSADO', `Áudio de ${msg.from} transcrito e enviado para ${CONTATO_TRANSCRICAO}: "${texto}"`);
      } else {
        console.log(`[${new Date().toLocaleTimeString()}] Falha na transcrição do áudio de ${msg.from}`);
        log('ERRO', `Falha na transcrição do áudio de ${msg.from}`);
      }
    } catch (err) {
      console.error(`[ERRO] Falha ao processar áudio de ${msg.from}: ${err.message}`);
      log('ERRO', `Falha ao processar áudio de ${msg.from}: ${err.message}`);
    }
  }
});

// Evento: erro de autenticação
client.on('auth_failure', (msg) => {
  console.error('Falha na autenticação:', msg);
  log('ERRO', `Falha na autenticação: ${msg}`);
});

// Inicializa o cliente
client.initialize();

console.log('Bot WhatsApp iniciado. Aguardando autenticação...');
