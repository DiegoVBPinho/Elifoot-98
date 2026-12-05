/* ==========================================================================
   ELIFOOT 98 PREMIUM — app.js
   ========================================================================== */

// =================== PONTUAÇÃO ===================
// anim = classe de animação do ícone quando exibido em rankings/prêmios.
const SCORE_ICONS = [
  {icon:'🏆', label:'Campeão da Primeira Divisão', val:100, anim:'anim-shine', counter:true},
  {icon:'🍸', label:'Campeão da Taça',              val:50,  anim:'anim-shine', counter:true},
  {icon:'🗒️', label:'Assinou o Termo',               val:-20, anim:'anim-wiggle'},
  {icon:'🍆', label:'Gylson Cleina',                 val:-5,  anim:'anim-wiggle', auto:true},
  {icon:'🦆', label:'1º Demitido',                   val:-5,  anim:'anim-duck'},
  {icon:'⚽', label:'Rei do Pênalti',                val:-1, anim:'anim-spin', auto:true},
  {icon:'🎁', label:'Rei do Distrital',              val:-1, anim:'anim-bounce', auto:true},
  {icon:'💵', label:'Começou com 2 Mi',              val:-1, anim:'anim-flip'},
  {icon:'👆', label:'Subiu na 1ª Rodada',             val:10,  anim:'anim-bounce'},
  {icon:'⬆️', label:'Melhor colocado no ranking',    val:5,   anim:'anim-spin-slow'},
  {icon:'1️⃣', label:'Parou na 1ª Divisão',           val:5,   anim:'anim-spin-slow'},
  {icon:'2️⃣', label:'Parou na 2ª Divisão',           val:3,   anim:'anim-spin-slow'},
  {icon:'3️⃣', label:'Parou na 3ª Divisão',           val:1,   anim:'anim-spin-slow'},
  {icon:'👕', label:'Time Dado',                      val:-1,  anim:'anim-wiggle', counter:true},
  // "seasonBonus": não é marcado rodada a rodada — é recalculado ao vivo a
  // partir de quem foi marcado mais vezes como "Melhor colocado no ranking"
  // na temporada (ver computeRoundLeaders) e soma só UMA VEZ no total do
  // jogador, não uma vez por rodada. Por isso roundScore() ignora esse
  // índice e playerTotal() soma ele à parte.
  {icon:'🥇', label:'Líder de Rodadas (Temporada)',  val:20,  anim:'anim-shine', auto:true, seasonBonus:true},
];
// Índices fixos de eventos que têm lógica especial em outros lugares do
// código (Cleina/Pênalti/Distrital são "auto"; 1º Demitido sincroniza com o
// contador acumulativo "Demitido"; Líder de Rodadas é o bônus de temporada).
const IDX_CLEINA = 3;
const IDX_DEMITIDO_EVENTO = 4;
const IDX_PEN = 5;
const IDX_DIST = 6;
const IDX_MELHOR_RANKING = 9;
const IDX_ROUND_LEADER = SCORE_ICONS.length - 1;

const MAX_PLAYERS = 6;
const MAX_ROUNDS = 10;
// Cores por jogador no gráfico de pontuação por rodada — atribuídas por
// posição no array save.players (ordem fixa, nunca "gira" quando alguém sai/
// entra). De propósito fora da paleta semântica do app (ouro = líder/
// positivo, vermelho = negativo), pra não confundir "cor do jogador" com
// "sinal da pontuação".
const PLAYER_CHART_COLORS = ['#5B9BFF', '#F472B6', '#2DD4BF', '#A78BFA', '#FF9F5A', '#8FD14F'];
const LOCAL_KEY = 'elifoot98_premium_v11';

let state = { saves: [], activeSaveId: null };
let syncTimer = null;
let selectedReportPlayer = null;
// Jogador isolado no gráfico "Pontuação por rodada" (clicou no nome na
// legenda) — null mostra todo mundo. Fica fora da função de render pra
// sobreviver a re-renders (o dashboard inteiro re-renderiza a cada evento
// marcado).
let seasonChartFocus = null;
function toggleSeasonChartFocus(p){
  seasonChartFocus = (seasonChartFocus === p) ? null : p;
  renderSeasonLineChart();
}

// =================== SAVES (jogos separados) ===================
function makeSave(name){
  const id = 'save_' + Date.now() + '_' + Math.floor(Math.random()*10000);
  return {
    id, name: name || 'Jogo 1',
    players: [],
    currentGame: { rounds:[{}], penalties:[{}], distrital:[{}], cleina:[{}], chamado:[{}], demitido:[{}], ajuste:[{}], currentRound:0 },
    games: []
  };
}
function cur(){
  return state.saves.find(s=>s.id === state.activeSaveId) || state.saves[0];
}

// =================== STORAGE (local) ===================
function loadLocal(){
  try{
    const s = localStorage.getItem(LOCAL_KEY);
    if(s){ const parsed = JSON.parse(s); normalizeState(parsed); return parsed; }
  }catch(e){}
  return null;
}
function saveLocal(){ localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); }

function normalizeSave(sv){
  if(!sv.currentGame) sv.currentGame = { rounds:[{}], penalties:[{}], distrital:[{}], cleina:[{}], chamado:[{}], demitido:[{}], currentRound:0 };
  if(!sv.currentGame.rounds) sv.currentGame.rounds = [{}];
  if(!sv.currentGame.penalties) sv.currentGame.penalties = sv.currentGame.rounds.map(()=>({}));
  if(!sv.currentGame.distrital) sv.currentGame.distrital = sv.currentGame.rounds.map(()=>({}));
  // Cleina (auto, começa em 1 por técnico), Chamado pra Time (+1/clique) e
  // Demitido (-1/clique) — contadores novos; saves antigos ganham arrays
  // vazios do tamanho certo (o valor-base de cada um é resolvido na leitura).
  if(!sv.currentGame.cleina) sv.currentGame.cleina = sv.currentGame.rounds.map(()=>({}));
  if(!sv.currentGame.chamado) sv.currentGame.chamado = sv.currentGame.rounds.map(()=>({}));
  if(!sv.currentGame.demitido) sv.currentGame.demitido = sv.currentGame.rounds.map(()=>({}));
  if(!sv.currentGame.ajuste) sv.currentGame.ajuste = sv.currentGame.rounds.map(()=>({}));
  if(typeof sv.currentGame.currentRound !== 'number') sv.currentGame.currentRound = 0;
  if(!sv.players) sv.players = [];
  if(!sv.games) sv.games = [];
  if(!sv.id) sv.id = 'save_' + Date.now() + '_' + Math.floor(Math.random()*10000);
  if(!sv.name) sv.name = 'Jogo';
}
function normalizeState(s){
  if(!s.saves){
    const migrated = makeSave('Jogo 1');
    migrated.players = s.players || [];
    migrated.currentGame = s.currentGame || migrated.currentGame;
    migrated.games = s.games || [];
    s.saves = [migrated];
    s.activeSaveId = migrated.id;
    delete s.players; delete s.currentGame; delete s.games;
  }
  if(!Array.isArray(s.saves) || !s.saves.length){ s.saves = [makeSave('Jogo 1')]; }
  s.saves.forEach(normalizeSave);
  if(!s.activeSaveId || !s.saves.find(x=>x.id===s.activeSaveId)) s.activeSaveId = s.saves[0].id;
  // Hall da Fama é um registro global e permanente — vive fora de cada
  // "jogo" (save) pra sobreviver a reset de temporada, reset de histórico e
  // até exclusão de um jogo inteiro. Reconstituído/mesclado a cada carga.
  backfillHallOfFame(s);
}

// =================== HALL DA FAMA (registro global e imutável) ===================
// Rei do Elifoot, Rei da Dobradinha e Café com Leite são feitos que, uma vez
// registrados, NUNCA são apagados — nem por "resetar temporada", nem por
// "apagar histórico deste jogo", nem por excluir o jogo inteiro e criar um
// novo com outros técnicos. Por isso ficam num ledger à parte (state.hallOfFame),
// que a gente só ACRESCENTA (nunca reescreve/apaga), e que é reconstruído a
// partir do histórico de todos os jogos toda vez que o estado carrega — então
// mesmo dados antigos (de antes dessa funcionalidade existir) entram pra valer.
function ensureHallOfFame(s){
  if(!s.hallOfFame) s.hallOfFame = { reiElifoot:[], reiDobradinha:[], cafeComLeite:[] };
  if(!Array.isArray(s.hallOfFame.reiElifoot)) s.hallOfFame.reiElifoot = [];
  if(!Array.isArray(s.hallOfFame.reiDobradinha)) s.hallOfFame.reiDobradinha = [];
  if(!Array.isArray(s.hallOfFame.cafeComLeite)) s.hallOfFame.cafeComLeite = [];
}
function hallEntryKey(type, e){ return [type, e.saveId, e.seasonNum, e.name].join('::'); }
function mergeHallOfFame(s, entries){
  ensureHallOfFame(s);
  const existingKeys = new Set();
  ['reiElifoot','reiDobradinha','cafeComLeite'].forEach(type=>{
    s.hallOfFame[type].forEach(e=> existingKeys.add(hallEntryKey(type,e)));
  });
  ['reiElifoot','reiDobradinha','cafeComLeite'].forEach(type=>{
    (entries[type]||[]).forEach(e=>{
      const k = hallEntryKey(type,e);
      if(!existingKeys.has(k)){ s.hallOfFame[type].push(e); existingKeys.add(k); }
    });
  });
}
// A partir do histórico de UM jogo (save), calcula os feitos permanentes que
// já aconteceram nele: Rei do Elifoot (3 temporadas seguidas), Rei da
// Dobradinha (2+ dobradinhas — 1ª Div + Taça na mesma rodada — dentro da
// MESMA temporada, algo bem difícil) e Café com Leite (por temporada).
function deriveHallEntriesForSave(save){
  const reiElifoot=[], reiDobradinha=[], cafeComLeite=[];
  let streakPlayer=null, streakCount=0;
  save.games.forEach(g=>{
    if(g.winner === streakPlayer){ streakCount++; } else { streakPlayer = g.winner; streakCount = 1; }
    if(streakCount === 3){ reiElifoot.push({name:streakPlayer, date:g.date, seasonNum:g.gameNum, saveId:save.id, saveName:save.name}); }

    g.players.forEach(p=>{
      const count = g.rounds.filter(r=> r[p] && r[p][0] && r[p][1]).length;
      if(count >= 2){ reiDobradinha.push({name:p, date:g.date, seasonNum:g.gameNum, saveId:save.id, saveName:save.name, count}); }
    });

    if(g.cafe){
      g.cafe.split(', ').filter(Boolean).forEach(name=>{
        cafeComLeite.push({name, date:g.date, seasonNum:g.gameNum, saveId:save.id, saveName:save.name});
      });
    }
  });
  return {reiElifoot, reiDobradinha, cafeComLeite};
}
function backfillHallOfFame(s){
  ensureHallOfFame(s);
  s.saves.forEach(save=> mergeHallOfFame(s, deriveHallEntriesForSave(save)));
}

// =================== STORAGE (Google Sheets via Apps Script) ===================
async function fetchRemoteState(){
  if(!APPS_SCRIPT_URL) return null;
  const res = await fetch(APPS_SCRIPT_URL + '?action=load&t=' + Date.now());
  if(!res.ok) throw new Error('Falha ao ler a planilha');
  const data = await res.json();
  if(data && data.state) return data.state;
  return null;
}
async function pushRemoteState(){
  if(!APPS_SCRIPT_URL) return;
  await fetch(APPS_SCRIPT_URL, {
    method:'POST',
    headers:{ 'Content-Type':'text/plain;charset=utf-8' },
    body: JSON.stringify({ action:'save', state })
  });
}
function setSyncStatus(mode, text){
  document.querySelectorAll('.sync-dot').forEach(d=>{
    d.classList.remove('ok','busy','err');
    if(mode) d.classList.add(mode);
  });
  const t = document.getElementById('syncText');
  if(t && text) t.textContent = text;
}
async function initState(){
  const local = loadLocal();
  if(local) state = local;
  else state = { saves:[makeSave('Jogo 1')], activeSaveId:null };
  if(!state.activeSaveId) state.activeSaveId = state.saves[0].id;

  if(!APPS_SCRIPT_URL){
    setSyncStatus('', 'Rodando localmente (configure js/config.js para sincronizar com todos)');
    renderAll();
    return;
  }
  setSyncStatus('busy', 'Carregando dados da planilha…');
  try{
    const remote = await fetchRemoteState();
    if(remote && Object.keys(remote).length){ normalizeState(remote); state = remote; saveLocal(); }
    setSyncStatus('ok', 'Sincronizado com a planilha');
  }catch(e){
    setSyncStatus('err', 'Não consegui falar com a planilha — usando dados salvos neste aparelho');
  }
  renderAll();
}
function saveState(){
  saveLocal();
  if(!APPS_SCRIPT_URL) return;
  clearTimeout(syncTimer);
  setSyncStatus('busy', 'Salvando…');
  syncTimer = setTimeout(async ()=>{
    try{ await pushRemoteState(); setSyncStatus('ok', 'Sincronizado com a planilha'); }
    catch(e){ setSyncStatus('err', 'Erro ao salvar na planilha — tentando de novo mais tarde'); }
  }, 1200);
}
async function syncNow(manual){
  if(!APPS_SCRIPT_URL){ toast('Configure a URL do Google Apps Script em js/config.js primeiro.'); return; }
  setSyncStatus('busy', 'Sincronizando…');
  try{
    await pushRemoteState();
    const remote = await fetchRemoteState();
    if(remote && Object.keys(remote).length){ normalizeState(remote); state = remote; saveLocal(); renderAll(); }
    setSyncStatus('ok', 'Sincronizado com a planilha');
    if(manual) toast('Sincronizado com sucesso ✔');
  }catch(e){
    setSyncStatus('err', 'Falha ao sincronizar');
    if(manual) toast('Não consegui sincronizar. Veja o console para detalhes.');
  }
}

// =================== TOAST ===================
function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(()=>t.classList.remove('show'), 3000);
}

// =================== MODAL ===================
function openModal(id){ document.getElementById(id).classList.add('show'); }
function closeModal(id){ document.getElementById(id).classList.remove('show'); }
function openPlayersModal(){ renderPlayerInputs(); openModal('modalPlayers'); }

// =================== SAVES: UI ===================
function openSavesModal(){ renderSavesList(); openModal('modalSaves'); }
function renderSavesList(){
  const c = document.getElementById('savesList');
  c.innerHTML = state.saves.map(s=>{
    const active = s.id === state.activeSaveId;
    return `<div class="save-card ${active?'active':''}">
      <div class="save-card-top">
        <div>
          <div style="font-weight:700;">${escapeHtml(s.name)} ${active?'<span class="chip gold" style="margin-left:6px;">ativo</span>':''}</div>
          <div class="section-sub" style="margin:4px 0 0;font-size:12px;">${s.players.length} técnico(s) · Temporada ${s.games.length+1} · Rodada ${s.currentGame.currentRound+1}/${MAX_ROUNDS}</div>
        </div>
        <div class="save-card-actions">
          ${active ? '' : `<button class="btn btn-primary btn-sm" onclick="switchSave('${s.id}')">▶ Jogar</button>`}
          <button class="btn btn-ghost btn-sm" onclick="renameSave('${s.id}')">✎ Renomear</button>
          <button class="btn btn-danger btn-sm" onclick="deleteSave('${s.id}')">🗑</button>
        </div>
      </div>
    </div>`;
  }).join('');
}
function createSave(){
  const input = document.getElementById('newSaveName');
  const name = input.value.trim() || ('Jogo ' + (state.saves.length + 1));
  const s = makeSave(name);
  state.saves.push(s);
  state.activeSaveId = s.id;
  input.value = '';
  saveState(); closeModal('modalSaves'); renderAll();
  toast('Novo jogo criado: ' + name);
}
function switchSave(id){
  state.activeSaveId = id;
  saveState(); closeModal('modalSaves'); renderAll();
  toast('Jogo ativo agora: ' + cur().name);
}
function renameSave(id){
  const s = state.saves.find(x=>x.id===id); if(!s) return;
  const name = prompt('Novo nome do jogo:', s.name);
  if(name && name.trim()){ s.name = name.trim().slice(0,40); saveState(); renderSavesList(); renderActiveSaveLabel(); toast('Jogo renomeado.'); }
}
function deleteSave(id){
  if(state.saves.length <= 1){ toast('Precisa manter pelo menos 1 jogo salvo.'); return; }
  if(!confirm('Excluir este jogo e todo o histórico dele? Não tem volta.')) return;
  state.saves = state.saves.filter(s=>s.id!==id);
  if(state.activeSaveId === id) state.activeSaveId = state.saves[0].id;
  saveState(); renderSavesList(); renderAll();
  toast('Jogo excluído.');
}
function renderActiveSaveLabel(){ const el = document.getElementById('activeSaveLabel'); if(el) el.textContent = cur().name; }

// =================== JOGADORES ===================
function renderPlayerInputs(){
  const save = cur();
  const c = document.getElementById('playerInputs'); c.innerHTML = '';
  for(let i=0;i<MAX_PLAYERS;i++){
    const val = save.players[i] || '';
    const row = document.createElement('div');
    row.className = 'player-input-row';
    row.innerHTML = `<input class="field" id="pi${i}" maxlength="16" placeholder="Técnico ${i+1}" value="${escapeHtml(val)}" onkeydown="if(event.key==='Enter'){event.preventDefault();savePlayers();}">`;
    c.appendChild(row);
  }
}
// Troca oldName por newName em todo lugar que guarda dados por nome de
// jogador — temporada atual e todas as temporadas já arquivadas — pra um
// técnico poder corrigir/trocar o nome sem perder o histórico dele (sem isso
// o jogo tratava a mudança de nome como se fosse um jogador novo).
function renamePlayerEverywhere(save, oldName, newName){
  const renameKey = (obj)=>{
    if(obj && Object.prototype.hasOwnProperty.call(obj, oldName)){
      obj[newName] = obj[oldName];
      delete obj[oldName];
    }
  };
  save.currentGame.rounds.forEach(renameKey);
  save.currentGame.penalties.forEach(renameKey);
  save.currentGame.distrital.forEach(renameKey);
  save.currentGame.cleina.forEach(renameKey);
  save.currentGame.chamado.forEach(renameKey);
  save.currentGame.demitido.forEach(renameKey);
  save.games.forEach(g=>{
    g.players = g.players.map(p=> p===oldName ? newName : p);
    renameKey(g.scores);
    renameKey(g.penalties);
    renameKey(g.distrital);
    renameKey(g.demitido);
    renameKey(g.chamado);
    renameKey(g.roundWins);
    g.rounds.forEach(renameKey);
    if(g.winner === oldName) g.winner = newName;
    if(g.reiPen === oldName) g.reiPen = newName;
    if(g.reiDist === oldName) g.reiDist = newName;
    if(g.maisDemitido === oldName) g.maisDemitido = newName;
    if(g.maisChamado === oldName) g.maisChamado = newName;
    if(g.cafe){
      g.cafe = g.cafe.split(', ').map(p=> p===oldName ? newName : p).join(', ');
    }
  });
  if(selectedReportPlayer === oldName) selectedReportPlayer = newName;
}

// Quando um técnico é DELETADO de vez (não renomeado) na gestão de
// técnicos, apaga todo rastro dele: rodada atual, pênaltis, distrital, e
// também as temporadas já arquivadas (placares, rounds, roundWins, café com
// leite). Se ele era o campeão/rei do pênalti/rei do distrital de alguma
// temporada arquivada, recalcula esse prêmio entre quem sobrou, em vez de
// deixar um nome fantasma. O Hall da Fama NÃO é tocado — ele é permanente
// por definição, sobrevive até a jogos inteiros sendo apagados.
function purgePlayerEverywhere(save, name){
  const stripKey = (obj)=>{ if(obj && Object.prototype.hasOwnProperty.call(obj, name)) delete obj[name]; };

  save.currentGame.rounds.forEach(stripKey);
  save.currentGame.penalties.forEach(stripKey);
  save.currentGame.distrital.forEach(stripKey);
  save.currentGame.cleina.forEach(stripKey);
  save.currentGame.chamado.forEach(stripKey);
  save.currentGame.demitido.forEach(stripKey);

  save.games.forEach(g=>{
    if(!g.players.includes(name)) return;
    g.players = g.players.filter(p=> p!==name);
    stripKey(g.scores);
    stripKey(g.penalties);
    stripKey(g.distrital);
    stripKey(g.demitido);
    stripKey(g.chamado);
    stripKey(g.roundWins);
    g.rounds.forEach(stripKey);

    if(g.cafe){
      g.cafe = g.cafe.split(', ').filter(p=> p && p!==name).join(', ');
    }
    if(g.winner === name){
      let bestP='', bestScore=-Infinity;
      g.players.forEach(p=>{ if((g.scores[p]||0) > bestScore){ bestScore=g.scores[p]||0; bestP=p; } });
      g.winner = bestP;
    }
    if(g.reiPen === name){
      let bestP='', bestVal=0;
      g.players.forEach(p=>{ if((g.penalties[p]||0) > bestVal){ bestVal=g.penalties[p]||0; bestP=p; } });
      g.reiPen = bestP; g.reiPenTotal = bestVal;
    }
    if(g.reiDist === name){
      let bestP='', bestVal=0;
      g.players.forEach(p=>{ if((g.distrital[p]||0) > bestVal){ bestVal=g.distrital[p]||0; bestP=p; } });
      g.reiDist = bestP; g.reiDistTotal = bestVal;
    }
    if(g.maisDemitido === name && g.demitido){
      let bestP='', bestVal=0;
      g.players.forEach(p=>{ if((g.demitido[p]||0) > bestVal){ bestVal=g.demitido[p]||0; bestP=p; } });
      g.maisDemitido = bestP; g.maisDemitidoTotal = bestVal;
    }
    if(g.maisChamado === name && g.chamado){
      let bestP='', bestVal=0;
      g.players.forEach(p=>{ if((g.chamado[p]||0) > bestVal){ bestVal=g.chamado[p]||0; bestP=p; } });
      g.maisChamado = bestP; g.maisChamadoTotal = bestVal;
    }
  });

  if(selectedReportPlayer === name) selectedReportPlayer = null;
  if(selectedSkillPlayer === name) selectedSkillPlayer = null;
}

function savePlayers(){
  const save = cur();
  const oldPlayers = [...save.players];
  const rawValues = [];
  for(let i=0;i<MAX_PLAYERS;i++){
    const el = document.getElementById('pi'+i);
    rawValues.push(el.value.trim());
  }

  // Bloqueia nomes duplicados entre técnicos — se dois técnicos ficarem com
  // o mesmo nome, os dados de ambos colapsam na mesma chave (rounds/
  // penalties/distrital são indexados por nome) e um apaga o histórico do
  // outro silenciosamente. Isso não pode passar.
  const filled = rawValues.filter(v=> v);
  const uniqueFilled = new Set(filled.map(v=> v.toLowerCase()));
  if(uniqueFilled.size !== filled.length){
    toast('Tem dois técnicos com o mesmo nome — corrija antes de salvar.');
    return;
  }

  // Se o nome de um técnico mudou na mesma posição (edição, não exclusão),
  // trata como renomeação e migra o histórico dele pro nome novo.
  const renamedOldNames = new Set();
  for(let i=0;i<MAX_PLAYERS;i++){
    const oldName = oldPlayers[i];
    const newName = rawValues[i];
    if(oldName && newName && oldName !== newName && !rawValues.includes(oldName)){
      renamePlayerEverywhere(save, oldName, newName);
      renamedOldNames.add(oldName);
    }
  }

  const players = rawValues.filter(v=> v);

  // Quem sumiu de vez (apagado, não renomeado) tem TODOS os dados dele
  // removidos — inclusive das temporadas já arquivadas — pra não sobrar
  // lixo grudado no nome (o que seria um bug feio se outro técnico usasse
  // o mesmo nome depois).
  oldPlayers.forEach(op=>{
    if(op && !players.includes(op) && !renamedOldNames.has(op)){
      purgePlayerEverywhere(save, op);
    }
  });

  save.players = players;
  save.currentGame.rounds.forEach(r=> players.forEach(p=>{ if(!r[p]) r[p]={}; }));
  save.currentGame.penalties.forEach(p=> players.forEach(pl=>{ if(p[pl]===undefined) p[pl]=0; }));
  save.currentGame.distrital.forEach(d=> players.forEach(pl=>{ if(d[pl]===undefined) d[pl]=0; }));
  save.currentGame.cleina.forEach(cl=> players.forEach(pl=>{ if(cl[pl]===undefined) cl[pl]=1; }));
  save.currentGame.chamado.forEach(ch=> players.forEach(pl=>{ if(ch[pl]===undefined) ch[pl]=0; }));
  save.currentGame.demitido.forEach(dm=> players.forEach(pl=>{ if(dm[pl]===undefined) dm[pl]=0; }));
  saveState();
  closeModal('modalPlayers');
  renderAll();
  toast('Técnicos salvos ✔');
}
function renderPlayersList(){
  const save = cur();
  const c = document.getElementById('playersList');
  const chip = document.getElementById('playerCountChip');
  chip.textContent = save.players.length + ' / ' + MAX_PLAYERS;
  if(!save.players.length){ c.innerHTML = '<div class="empty-state" style="padding:12px 0;">Nenhum técnico cadastrado ainda.</div>'; return; }
  c.innerHTML = save.players.map(p=>`<div class="player-tag"><span class="dot"></span>${escapeHtml(p)}</div>`).join('');
}

// =================== RODADAS (com trava de edição) ===================
function isRoundEditable(idx){ return idx === cur().currentGame.rounds.length - 1; }

function renderRoundTabs(){
  const save = cur();
  const c = document.getElementById('roundTabs'); c.innerHTML = '';
  const max = save.currentGame.rounds.length;
  for(let i=0;i<max;i++){
    const editable = isRoundEditable(i);
    const btn = document.createElement('button');
    let cls = 'round-tab';
    if(i === save.currentGame.currentRound) cls += ' active';
    cls += editable ? ' current' : ' locked';
    btn.className = cls;
    btn.innerHTML = editable ? String(i+1) : (i+1) + ' 🔒';
    btn.onclick = ()=> selectRound(i);
    c.appendChild(btn);
  }
  document.getElementById('curRoundLabel').textContent = save.currentGame.currentRound + 1;
  document.getElementById('maxRoundLabel').textContent = MAX_ROUNDS;
  document.getElementById('heroRoundNum').textContent = save.currentGame.rounds.length;
  document.getElementById('heroSeasonNum').textContent = save.games.length + 1;
  document.getElementById('bigRoundNum').textContent = save.currentGame.rounds.length;
  document.getElementById('bigSeasonNum').textContent = save.games.length + 1;
  document.getElementById('navRoundBadge').textContent = `RODADA ${save.currentGame.rounds.length}/${MAX_ROUNDS} · T${save.games.length + 1}`;
  updateReopenRoundButton();

  const note = document.getElementById('roundLockNote');
  if(!isRoundEditable(save.currentGame.currentRound)){
    note.innerHTML = `<div class="round-lock-note">🔒 Você está vendo a Rodada ${save.currentGame.currentRound+1} — ela já foi encerrada e não pode ser editada. Clique na última rodada pra voltar a registrar.</div>`;
  }else{
    note.innerHTML = '';
  }
}
function selectRound(idx){
  cur().currentGame.currentRound = idx;
  hideRoundBanner();
  renderGameSection();
}
function hideRoundBanner(){
  const b = document.getElementById('roundStatusBanner');
  if(b){ b.style.display = 'none'; b.innerHTML=''; }
}

// Fecha a rodada atual e abre a próxima. Se já estiver na 10ª, encerra a
// temporada inteira automaticamente (arquiva no histórico).
function finishRound(){
  const save = cur();
  if(!save.players.length){ toast('Cadastre os técnicos primeiro!'); return; }

  const isLastRound = save.currentGame.rounds.length >= MAX_ROUNDS;
  const confirmMsg = isLastRound
    ? 'Finalizar a Rodada 10 encerra a temporada inteira e arquiva os resultados no histórico. Tem certeza?'
    : `Tem certeza que quer finalizar a Rodada ${save.currentGame.rounds.length}? Depois de encerrada ela fica travada — se fechar sem querer, dá pra reabrir logo em seguida pelo botão "Reabrir rodada".`;
  if(!confirm(confirmMsg)) return;

  if(isLastRound){
    archiveSeason();
    return;
  }

  const closedNum = save.currentGame.rounds.length;
  const newRound = {}; save.players.forEach(p=> newRound[p] = {});
  const newPen = {}; save.players.forEach(p=> newPen[p] = 0);
  const newDist = {}; save.players.forEach(p=> newDist[p] = 0);
  const newCleina = {}; save.players.forEach(p=> newCleina[p] = 1);
  const newChamado = {}; save.players.forEach(p=> newChamado[p] = 0);
  const newDemitido = {}; save.players.forEach(p=> newDemitido[p] = 0);
  save.currentGame.rounds.push(newRound);
  save.currentGame.penalties.push(newPen);
  save.currentGame.distrital.push(newDist);
  save.currentGame.cleina.push(newCleina);
  save.currentGame.chamado.push(newChamado);
  save.currentGame.demitido.push(newDemitido);
  save.currentGame.currentRound = save.currentGame.rounds.length - 1;
  saveState();

  const banner = document.getElementById('roundStatusBanner');
  banner.style.display = 'flex';
  banner.innerHTML = `<span class="rsb-icon">✅</span><div><div class="rsb-title">RODADA ${closedNum} — ENCERRADA</div><div class="section-sub rsb-sub">Agora registrando a Rodada ${save.currentGame.currentRound+1}. Os campos abaixo já foram zerados.</div></div>`;

  renderGameSection();
  renderLeaderboard(); renderSeasonAwards(); renderDobradinhaBanner();
  document.getElementById('rodada').scrollIntoView({behavior:'smooth', block:'start'});
}

// Existe rodada fechada pra reabrir? Só cobre o caso comum (fechou uma
// rodada de 1 a 9 sem querer): a rodada extra criada ao fechar ainda está
// vazia/sem uso. Não cobre o fechamento da Rodada 10 (que arquiva a
// temporada inteira e zera os contadores por rodada — não dá pra desfazer
// com segurança sem perder dado).
function canReopenRound(){
  return cur().currentGame.rounds.length > 1;
}
// Desfaz o fechamento da rodada mais recente: apaga a rodada seguinte (a
// que foi criada na hora de fechar) e libera a anterior pra edição de novo.
function reopenLastRound(){
  const save = cur();
  if(!canReopenRound()){ toast('Não tem rodada fechada pra reabrir agora.'); return; }
  if(!confirm('Reabrir a última rodada encerrada? A rodada seguinte (criada ao fechar) será apagada e a anterior volta a ficar editável.')) return;

  save.currentGame.rounds.pop();
  save.currentGame.penalties.pop();
  save.currentGame.distrital.pop();
  save.currentGame.cleina.pop();
  save.currentGame.chamado.pop();
  save.currentGame.demitido.pop();
  save.currentGame.currentRound = save.currentGame.rounds.length - 1;
  saveState();
  hideRoundBanner();
  renderAll();
  toast('Rodada ' + (save.currentGame.currentRound + 1) + ' reaberta ✔');
  const rodadaEl = document.getElementById('rodada');
  if(rodadaEl) rodadaEl.scrollIntoView({behavior:'smooth', block:'start'});
}

// Cria (uma única vez) o botão "Reabrir rodada" logo ao lado do botão que
// chama finishRound() no HTML, sem precisar editar o index.html na mão.
// Procura primeiro por onclick="finishRound()" e, se não achar (ex: o botão
// usa addEventListener em vez de onclick inline), cai pra busca por texto.
function findFinishRoundButton(){
  let btn = document.querySelector('[onclick^="finishRound"]');
  if(btn) return btn;
  return Array.from(document.querySelectorAll('button')).find(b => /finalizar\s*rodada/i.test(b.textContent || ''));
}
function ensureReopenRoundButton(){
  if(document.getElementById('btnReopenRound')) return;
  const finishBtn = findFinishRoundButton();
  if(!finishBtn) return;
  const btn = document.createElement('button');
  btn.id = 'btnReopenRound';
  btn.type = 'button';
  btn.className = 'btn btn-ghost btn-block';
  btn.textContent = '↩️ Reabrir rodada';
  btn.onclick = reopenLastRound;
  finishBtn.insertAdjacentElement('afterend', btn);
}
function updateReopenRoundButton(){
  ensureReopenRoundButton();
  const btn = document.getElementById('btnReopenRound');
  if(!btn) return;
  btn.style.display = canReopenRound() ? '' : 'none';
}

// =================== TABELA DE PONTUAÇÃO ===================
function renderScoreTable(){
  const save = cur();
  const t = document.getElementById('scoreTable');
  const round = save.currentGame.currentRound;
  const data = save.currentGame.rounds[round] || {};
  const editable = isRoundEditable(round);

  if(!save.players.length){
    t.innerHTML = '<tr><td class="empty-state">Cadastre os técnicos para começar a pontuar.</td></tr>';
    return;
  }

  let html = '<thead><tr><th>Evento</th>';
  save.players.forEach(p=> html += `<th>${escapeHtml(p)}</th>`);
  html += '</tr></thead><tbody>';

  const roundLeaders = computeRoundLeaders();
  SCORE_ICONS.forEach((s,i)=>{
    const ptsClass = s.val > 0 ? 'pos' : s.val < 0 ? 'neg' : '';
    html += `<tr><td><div class="event-label"><span>${s.icon}</span><span>${s.label}</span><span class="pts ${ptsClass}">${s.val>0?'+':''}${s.val}</span></div></td>`;
    // "1º Demitido" só pode valer pra UM técnico por rodada — quem já marcou
    // trava a caixinha dos outros (igual ao Rei do Pênalti, mas aqui é uma
    // trava manual, não um cálculo automático).
    const demitidoOwner = i === IDX_DEMITIDO_EVENTO
      ? save.players.find(pl=> !!((data[pl]||{})[i])) || null
      : null;
    save.players.forEach(p=>{
      const pdata = data[p] || {};
      if(s.counter){
        const cnt = Number(pdata[i])||0;
        if(editable){
          html += `<td><div class="stepper">
              <span class="step-btn minus" onclick="changeScoreCount('${escapeAttr(p)}',${i},-1)">−</span>
              <span class="step-count mono">${cnt}</span>
              <span class="step-btn plus" onclick="changeScoreCount('${escapeAttr(p)}',${i},1)">+</span>
            </div></td>`;
        }else{
          html += `<td><div class="stepper"><span class="step-count mono">${cnt}</span></div></td>`;
        }
        return;
      }
      // Bônus de temporada (Líder de Rodadas): não vem de pdata, vem de quem
      // foi "Melhor colocado no ranking" mais vezes até agora.
      const checked = s.seasonBonus ? roundLeaders.includes(p) : !!pdata[i];
      if(s.auto){
        html += `<td><span class="toggle locked ${checked?'on':''}" title="Marcado automaticamente">${checked?'✓':''}</span></td>`;
      }else if(!editable){
        html += `<td><span class="toggle locked ${checked?'on':''}" title="Rodada encerrada">${checked?'✓':''}</span></td>`;
      }else if(demitidoOwner && demitidoOwner !== p){
        html += `<td><span class="toggle locked" title="Só um técnico pode ser o 1º Demitido por rodada">${''}</span></td>`;
      }else{
        html += `<td><span class="toggle ${checked?'on':''}" onclick="toggleScore('${escapeAttr(p)}',${i},this)">${checked?'✓':''}</span></td>`;
      }
    });
    html += '</tr>';
  });

  html += '<tr class="total-row"><td>TOTAL</td>';
  save.players.forEach(p=>{
    html += `<td class="mono" style="color:${totalColor(playerTotal(p))}">${playerTotal(p)}</td>`;
  });
  html += '</tr></tbody>';
  t.innerHTML = html;
}
function totalColor(total){ return total < 0 ? 'var(--danger)' : total > 0 ? 'var(--gold)' : 'var(--ivory)'; }

// Pontuação de UM jogador em UMA rodada específica: soma os eventos da
// tabela (SCORE_ICONS) + o contador "Chamado pra Time" (+1/clique) + o
// contador "Demitido" (-1/clique) — sendo que, se "1º Demitido" estiver
// marcado nessa rodada pra esse jogador, o primeiro "clique" do contador
// Demitido é de graça (o -5 do evento já cobre essa demissão; só a partir
// da 2ª demissão na rodada é que desconta -1 de verdade).
function roundScore(p, roundIdx){
  const save = cur();
  const rData = save.currentGame.rounds[roundIdx] || {};
  const pdata = rData[p] || {};
  let rs = 0;
  SCORE_ICONS.forEach((s,i)=>{
    if(s.seasonBonus) return; // não é por rodada — ver playerTotal()
    if(s.counter){ rs += (Number(pdata[i])||0) * s.val; } else if(pdata[i]){ rs += s.val; }
  });
  const chamadoData = save.currentGame.chamado[roundIdx] || {};
  rs += (chamadoData[p] || 0);
  const demitidoData = save.currentGame.demitido[roundIdx] || {};
  const demCount = demitidoData[p] || 0;
  const freeDem = pdata[IDX_DEMITIDO_EVENTO] ? 1 : 0;
  rs += -1 * Math.max(0, demCount - freeDem);
  // Ajuste manual de pontos (+/-) dado pelo botão no ranking: vale pra
  // rodada em que foi aplicado e entra no total da temporada.
  const ajusteData = save.currentGame.ajuste[roundIdx] || {};
  rs += (Number(ajusteData[p]) || 0);
  return rs;
}
function playerTotal(p){
  const save = cur();
  let total = 0;
  save.currentGame.rounds.forEach((r,idx)=> total += roundScore(p, idx));
  if(computeRoundLeaders().includes(p)) total += SCORE_ICONS[IDX_ROUND_LEADER].val;
  return total;
}

// Quantas rodadas cada jogador já venceu na temporada atual (ver
// computeRoundWinner — empate ou 0x0 não conta pra ninguém).
function computeRoundWinsCounts(){
  const save = cur();
  const counts = {}; save.players.forEach(p=> counts[p] = 0);
  save.currentGame.rounds.forEach((r,idx)=>{
    const w = computeRoundWinner(idx, save.players);
    if(w) counts[w] = (counts[w]||0) + 1;
  });
  return counts;
}
// Quantas vezes cada jogador foi marcado "Melhor colocado no ranking"
// (SCORE_ICONS[IDX_MELHOR_RANKING]) na temporada atual.
function computeMelhorRankingCounts(){
  const save = cur();
  const counts = {}; save.players.forEach(p=> counts[p] = 0);
  save.currentGame.rounds.forEach(r=>{
    save.players.forEach(p=>{ if(r[p] && r[p][IDX_MELHOR_RANKING]) counts[p] = (counts[p]||0) + 1; });
  });
  return counts;
}
// Quem foi "Melhor colocado no ranking" mais vezes na temporada — vira o
// "Líder de Rodadas" e ganha o bônus de temporada (SCORE_ICONS[IDX_ROUND_LEADER].val).
// Empate no topo: todos os empatados recebem (mesma regra do Rei do
// Pênalti/Distrital). O bônus só existe a partir da 10ª rodada — não faz
// sentido premiar "quem lidera até agora" enquanto a temporada ainda nem
// chegou na última rodada.
function computeRoundLeaders(){
  const save = cur();
  if(save.currentGame.rounds.length < MAX_ROUNDS) return [];
  const counts = computeMelhorRankingCounts();
  let max = 0;
  save.players.forEach(p=>{ if(counts[p] > max) max = counts[p]; });
  if(max <= 0) return [];
  return save.players.filter(p=> counts[p] === max);
}

function toggleScore(player, iconIdx, el){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)){ toast('Essa rodada já foi encerrada.'); return; }
  if(!save.currentGame.rounds[round][player]) save.currentGame.rounds[round][player] = {};
  const cval = !!save.currentGame.rounds[round][player][iconIdx];
  const nval = !cval;
  if(iconIdx === IDX_DEMITIDO_EVENTO && nval){
    const rData = save.currentGame.rounds[round] || {};
    const already = save.players.find(pl=> pl!==player && !!((rData[pl]||{})[iconIdx]));
    if(already){ toast(`Só um técnico pode ser o 1º Demitido por rodada (já é ${already}).`); return; }
  }
  save.currentGame.rounds[round][player][iconIdx] = nval;
  // "1º Demitido" sincroniza com o contador acumulativo "Demitido": marcar
  // soma 1 (de graça, sem descontar ponto extra — o -5 do evento já cobre),
  // desmarcar tira esse 1 de volta.
  if(iconIdx === IDX_DEMITIDO_EVENTO){
    if(!save.currentGame.demitido[round]) save.currentGame.demitido[round] = {};
    const dcur = save.currentGame.demitido[round][player] || 0;
    save.currentGame.demitido[round][player] = Math.max(0, dcur + (nval?1:-1));
  }
  saveState();
  renderScoreTable();
  renderLeaderboard();
  renderSeasonAwards();
  renderDobradinhaBanner();
  if(iconIdx === IDX_DEMITIDO_EVENTO) renderDemitidoList();
}

// Eventos "contador" (ex: Campeão da Taça) podem acontecer mais de uma vez
// na mesma rodada — diferente do toggleScore, aqui o valor é um número que
// multiplica o valor-base do evento (ver roundScore).
function changeScoreCount(player, iconIdx, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)){ toast('Essa rodada já foi encerrada.'); return; }
  if(!save.currentGame.rounds[round][player]) save.currentGame.rounds[round][player] = {};
  const cval = Number(save.currentGame.rounds[round][player][iconIdx]) || 0;
  save.currentGame.rounds[round][player][iconIdx] = Math.max(0, cval + delta);
  saveState();
  renderScoreTable();
  renderLeaderboard();
  renderSeasonAwards();
  renderDobradinhaBanner();
}

// =================== AUTO REI (pênalti / distrital / cleina) ===================
// Pênalti e Distrital: quem tiver mais leva o "Rei" — em empate, TODOS os
// empatados no topo são marcados (cada um perde o ponto do evento).
// Cleina: mesma ideia, mas com valor-base 1 (não 0, já que ninguém "começa
// zerado" nesse contador) e, em caso de empate, NINGUÉM vira Cleina.
function updateAutoChecks(type){
  const save = cur();
  const round = save.currentGame.currentRound;
  let data, iconIdx, baseline, allowTieMultiple;
  if(type === 'pen'){ data = save.currentGame.penalties[round] || {}; iconIdx = IDX_PEN; baseline = 0; allowTieMultiple = true; }
  else if(type === 'dist'){ data = save.currentGame.distrital[round] || {}; iconIdx = IDX_DIST; baseline = 0; allowTieMultiple = true; }
  else { data = save.currentGame.cleina[round] || {}; iconIdx = IDX_CLEINA; baseline = 1; allowTieMultiple = false; }

  let max = -Infinity;
  save.players.forEach(p=>{ const val = data[p] ?? baseline; if(val > max) max = val; });
  let winners = save.players.filter(p=> (data[p] ?? baseline) === max && max > baseline);
  if(winners.length > 1 && !allowTieMultiple) winners = [];

  save.players.forEach(p=>{
    if(!save.currentGame.rounds[round][p]) save.currentGame.rounds[round][p] = {};
    save.currentGame.rounds[round][p][iconIdx] = winners.includes(p);
  });
  saveState();
  renderScoreTable();
  renderLeaderboard();
  renderSeasonAwards();
}

// =================== PÊNALTIS / DISTRITAL ===================
function renderPenaltyList(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const editable = isRoundEditable(round);
  const penData = save.currentGame.penalties[round] || {};
  const c = document.getElementById('penaltyList');
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos primeiro.</div>'; return; }
  c.innerHTML = save.players.map(p=>{
    const cnt = penData[p] || 0;
    const steppers = editable ? `
        <span class="step-btn minus" onclick="changePen('${escapeAttr(p)}',-1)">−</span>
        <span class="step-count mono" id="pen-${cssId(p)}">${cnt}</span>
        <span class="step-btn plus" onclick="changePen('${escapeAttr(p)}',1)">+</span>` : `<span class="step-count mono">${cnt}</span>`;
    return `<div class="counter-row"><span class="counter-name">${escapeHtml(p)}</span><div class="stepper">${steppers}</div></div>`;
  }).join('');
  updateReiPenaltyLabel();
  renderPenaltyTotals();
}
// Soma de pênaltis batidos por cada jogador em TODAS as rodadas da
// temporada atual (não só a rodada aberta) — pedido explícito: mostrar o
// total acumulado de todo mundo, não só de quem está na frente.
function renderPenaltyTotals(){
  const save = cur();
  const el = document.getElementById('penaltyTotals');
  if(!el) return;
  if(!save.players.length){ el.innerHTML = ''; return; }
  const totals = {}; save.players.forEach(p=> totals[p] = 0);
  save.currentGame.penalties.forEach(r=> save.players.forEach(p=> totals[p] += (r[p]||0)));
  el.innerHTML = `<div class="totals-mini-label">TOTAL NA TEMPORADA</div>` +
    save.players.map(p=> `<span><b>${escapeHtml(p)}</b> ${totals[p]}</span>`).join('');
}
function changePen(p, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)) return;
  const val = save.currentGame.penalties[round][p] || 0;
  save.currentGame.penalties[round][p] = Math.max(0, val + delta);
  const el = document.getElementById('pen-' + cssId(p));
  if(el) el.textContent = save.currentGame.penalties[round][p];
  updateReiPenaltyLabel();
  renderPenaltyTotals();
  updateAutoChecks('pen');
}
function updateReiPenaltyLabel(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const penData = save.currentGame.penalties[round] || {};
  let max = -1;
  save.players.forEach(p=>{ const v = penData[p]||0; if(v > max) max = v; });
  const winners = save.players.filter(p=> (penData[p]||0) === max && max > 0);
  const el = document.getElementById('reiPenLabel');
  if(el) el.textContent = winners.length ? winners.join(' & ') : '—';
}
function renderDistritalList(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const editable = isRoundEditable(round);
  const distData = save.currentGame.distrital[round] || {};
  const c = document.getElementById('distritalList');
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos primeiro.</div>'; return; }
  c.innerHTML = save.players.map(p=>{
    const cnt = distData[p] || 0;
    const steppers = editable ? `
        <span class="step-btn minus" onclick="changeDist('${escapeAttr(p)}',-1)">−</span>
        <span class="step-count mono" id="dist-${cssId(p)}">${cnt}</span>
        <span class="step-btn plus" onclick="changeDist('${escapeAttr(p)}',1)">+</span>` : `<span class="step-count mono">${cnt}</span>`;
    return `<div class="counter-row"><span class="counter-name">${escapeHtml(p)}</span><div class="stepper">${steppers}</div></div>`;
  }).join('');
  updateReiDistritalLabel();
  renderDistritalTotals();
}
// Mesma ideia do renderPenaltyTotals(), mas pro Distrital.
function renderDistritalTotals(){
  const save = cur();
  const el = document.getElementById('distritalTotals');
  if(!el) return;
  if(!save.players.length){ el.innerHTML = ''; return; }
  const totals = {}; save.players.forEach(p=> totals[p] = 0);
  save.currentGame.distrital.forEach(r=> save.players.forEach(p=> totals[p] += (r[p]||0)));
  el.innerHTML = `<div class="totals-mini-label">TOTAL NA TEMPORADA</div>` +
    save.players.map(p=> `<span><b>${escapeHtml(p)}</b> ${totals[p]}</span>`).join('');
}
function changeDist(p, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)) return;
  const val = save.currentGame.distrital[round][p] || 0;
  save.currentGame.distrital[round][p] = Math.max(0, val + delta);
  const el = document.getElementById('dist-' + cssId(p));
  if(el) el.textContent = save.currentGame.distrital[round][p];
  updateReiDistritalLabel();
  renderDistritalTotals();
  updateAutoChecks('dist');
}
function updateReiDistritalLabel(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const distData = save.currentGame.distrital[round] || {};
  let max = -1;
  save.players.forEach(p=>{ const v = distData[p]||0; if(v > max) max = v; });
  const winners = save.players.filter(p=> (distData[p]||0) === max && max > 0);
  const el = document.getElementById('reiDistLabel');
  if(el) el.textContent = winners.length ? winners.join(' & ') : '—';
}

// =================== CLEINA (auto — empate não marca ninguém) ===================
function renderCleinaList(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const editable = isRoundEditable(round);
  const cleinaData = save.currentGame.cleina[round] || {};
  const c = document.getElementById('cleinaList');
  if(!c) return;
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos primeiro.</div>'; return; }
  c.innerHTML = save.players.map(p=>{
    const cnt = cleinaData[p] ?? 1;
    const steppers = editable ? `
        <span class="step-btn minus" onclick="changeCleina('${escapeAttr(p)}',-1)">−</span>
        <span class="step-count mono" id="cleina-${cssId(p)}">${cnt}</span>
        <span class="step-btn plus" onclick="changeCleina('${escapeAttr(p)}',1)">+</span>` : `<span class="step-count mono">${cnt}</span>`;
    return `<div class="counter-row"><span class="counter-name">${escapeHtml(p)}</span><div class="stepper">${steppers}</div></div>`;
  }).join('');
  updateReiCleinaLabel();
}
function changeCleina(p, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)) return;
  const val = save.currentGame.cleina[round][p] ?? 1;
  save.currentGame.cleina[round][p] = Math.max(1, val + delta);
  const el = document.getElementById('cleina-' + cssId(p));
  if(el) el.textContent = save.currentGame.cleina[round][p];
  updateReiCleinaLabel();
  updateAutoChecks('cleina');
}
function updateReiCleinaLabel(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const cleinaData = save.currentGame.cleina[round] || {};
  let max = -Infinity;
  save.players.forEach(p=>{ const v = cleinaData[p] ?? 1; if(v > max) max = v; });
  const winners = save.players.filter(p=> (cleinaData[p] ?? 1) === max && max > 1);
  const el = document.getElementById('reiCleinaLabel');
  if(el) el.textContent = winners.length === 1 ? winners[0] : '—';
}

// =================== CHAMADO PRA TIME (+1/clique) E DEMITIDO (-1/clique) ===================
// Contadores diretos: cada clique já soma/desconta ponto na hora, não é
// "quem tem mais ganha" — todo mundo que clicar pontua/perde na mesma rodada.
// Rótulo genérico "quem tá na frente nessa rodada" pra contadores simples
// (Chamado pra Time / Demitido). Diferente do Rei do Pênalti/Distrital/Cleina,
// aqui NÃO existe efeito automático de pontuação — é só informativo, pra
// mostrar quem já acumulou mais cliques na rodada. Empate mostra os dois nomes.
function computeCounterRoundLeaderLabel(dataObj, players){
  const data = dataObj || {};
  let max = 0;
  players.forEach(p=>{ const v = data[p] || 0; if(v > max) max = v; });
  if(max <= 0) return '—';
  const winners = players.filter(p=> (data[p]||0) === max);
  return winners.map(escapeHtml).join(' & ');
}
function updateChamadoRoundLabel(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const el = document.getElementById('chamadoRoundLabel');
  if(el) el.textContent = computeCounterRoundLeaderLabel(save.currentGame.chamado[round], save.players);
}
function updateDemitidoRoundLabel(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const el = document.getElementById('demitidoRoundLabel');
  if(el) el.textContent = computeCounterRoundLeaderLabel(save.currentGame.demitido[round], save.players);
}
function renderChamadoList(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const editable = isRoundEditable(round);
  const data = save.currentGame.chamado[round] || {};
  const c = document.getElementById('chamadoList');
  if(!c) return;
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos primeiro.</div>'; updateChamadoRoundLabel(); return; }
  c.innerHTML = save.players.map(p=>{
    const cnt = data[p] || 0;
    const steppers = editable ? `
        <span class="step-btn minus" onclick="changeChamado('${escapeAttr(p)}',-1)">−</span>
        <span class="step-count mono" id="chamado-${cssId(p)}">${cnt}</span>
        <span class="step-btn plus" onclick="changeChamado('${escapeAttr(p)}',1)">+</span>` : `<span class="step-count mono">${cnt}</span>`;
    return `<div class="counter-row"><span class="counter-name">${escapeHtml(p)}</span><div class="stepper">${steppers}</div></div>`;
  }).join('');
  updateChamadoRoundLabel();
}
function changeChamado(p, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)) return;
  const val = save.currentGame.chamado[round][p] || 0;
  save.currentGame.chamado[round][p] = Math.max(0, val + delta);
  saveState();
  renderChamadoList();
  renderScoreTable();
  renderLeaderboard();
  renderSeasonAwards();
}
function renderDemitidoList(){
  const save = cur();
  const round = save.currentGame.currentRound;
  const editable = isRoundEditable(round);
  const data = save.currentGame.demitido[round] || {};
  const c = document.getElementById('demitidoList');
  if(!c) return;
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos primeiro.</div>'; updateDemitidoRoundLabel(); return; }
  c.innerHTML = save.players.map(p=>{
    const cnt = data[p] || 0;
    const steppers = editable ? `
        <span class="step-btn minus" onclick="changeDemitido('${escapeAttr(p)}',-1)">−</span>
        <span class="step-count mono" id="demitido-${cssId(p)}">${cnt}</span>
        <span class="step-btn plus" onclick="changeDemitido('${escapeAttr(p)}',1)">+</span>` : `<span class="step-count mono">${cnt}</span>`;
    return `<div class="counter-row"><span class="counter-name">${escapeHtml(p)}</span><div class="stepper">${steppers}</div></div>`;
  }).join('');
  updateDemitidoRoundLabel();
}
function changeDemitido(p, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)) return;
  const val = save.currentGame.demitido[round][p] || 0;
  save.currentGame.demitido[round][p] = Math.max(0, val + delta);
  saveState();
  renderDemitidoList();
  renderScoreTable();
  renderLeaderboard();
  renderSeasonAwards();
}

// =================== AJUSTE MANUAL DE PONTOS (+/-) ===================
// Botão no ranking pra dar (ou tirar) ponto de um jogador: +1 ou -1 por
// clique, na rodada atual. Sem trava em zero — o menos serve pra corrigir
// um ponto dado errado. Salva e sincroniza como os outros contadores.
function changeAjuste(p, delta){
  const save = cur();
  const round = save.currentGame.currentRound;
  if(!isRoundEditable(round)) return;
  if(!save.currentGame.ajuste[round]) save.currentGame.ajuste[round] = {};
  const val = save.currentGame.ajuste[round][p] || 0;
  save.currentGame.ajuste[round][p] = val + delta;
  saveState();
  renderLeaderboard();
  renderScoreTable();
  renderSeasonAwards();
}

// =================== HUMOR DOS TÉCNICOS (personagens) ===================
// Placeholder por enquanto: emoji de rosto. Quando você mandar as imagens
// dos personagens, é só trocar o retorno desta função por um <img>.
// Cara do técnico. Antes isso usava a posição no array ordenado (rank===0 /
// rank===último), o que SEMPRE dava uma carinha triste pra alguém, mesmo com
// todo mundo empatado em 0 — o sort é estável, então o empate "escolhia" um
// coitado arbitrário pra parecer o pior. Corrigido: só existe carinha feliz/
// triste quando alguém realmente se destaca (sozinho no topo ou sozinho no
// fundo) — empate (inclusive todo mundo em 0) é carinha neutra pra todos.
function moodEmoji(p, save){
  const totals = save.players.map(pl=> playerTotal(pl));
  const myScore = playerTotal(p);
  if(myScore < 0) return '😣';

  const maxScore = Math.max(...totals);
  const minScore = Math.min(...totals);
  const allTied = maxScore === minScore;
  if(allTied) return '😐';

  const leadersCount = totals.filter(t=> t===maxScore).length;
  if(myScore === maxScore && maxScore > 0 && leadersCount === 1) return '😄';

  const trailersCount = totals.filter(t=> t===minScore).length;
  if(myScore === minScore && trailersCount === 1) return '😞';

  return '😐';
}

// =================== RANKING AO VIVO (coach cards) ===================
function renderLeaderboard(){
  const save = cur();
  const c = document.getElementById('leaderList');
  renderSeasonLineChart();
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos para ver o ranking.</div>'; return; }
  const sorted = [...save.players].sort((a,b)=> playerTotal(b) - playerTotal(a));
  // Ninguém deve aparecer "em primeiro" enquanto todo mundo estiver zerado/empatado —
  // é um jogo de somatório de pontos, então só existe líder quando alguém realmente
  // abriu vantagem sobre os demais.
  const topTotal = sorted.length ? playerTotal(sorted[0]) : 0;
  const tiedAtTop = sorted.filter(p=> playerTotal(p) === topTotal).length > 1;
  const hasLeader = topTotal > 0 && !tiedAtTop;
  const roundWinCounts = computeRoundWinsCounts();
  const bonusLeaders = computeRoundLeaders();
  const bonusVal = SCORE_ICONS[IDX_ROUND_LEADER].val;
  c.innerHTML = sorted.map((p,i)=>{
    const total = playerTotal(p);
    const mood = moodEmoji(p, save);
    const isLeader = hasLeader && i===0;
    const wins = roundWinCounts[p] || 0;
    const getsBonus = bonusLeaders.includes(p);
    const ajuste = (save.currentGame.ajuste[save.currentGame.currentRound] || {})[p] || 0;
    return `<div class="coach-card ${isLeader?'leading':''}">
      <div class="coach-avatar-wrap">
        <div class="coach-avatar">${mood}</div>
        ${isLeader ? '<div class="coach-badge">👑</div>' : `<div class="coach-badge">${i+1}º</div>`}
      </div>
      <div class="coach-info">
        <div class="coach-name">${escapeHtml(p)}</div>
        <div class="coach-tags">
          <span class="chip" style="padding:2px 8px;font-size:11px;">🥇 ${wins}× em 1º</span>
          ${getsBonus ? `<span class="chip gold" style="padding:2px 8px;font-size:11px;">+${bonusVal} pts líder</span>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <span style="font-size:11px;opacity:.75;">Ajuste</span>
          <div class="stepper">
            <span class="step-btn minus" onclick="changeAjuste('${escapeAttr(p)}',-1)">−</span>
            <span class="step-count mono">${ajuste}</span>
            <span class="step-btn plus" onclick="changeAjuste('${escapeAttr(p)}',1)">+</span>
          </div>
        </div>
      </div>
      <div class="coach-score mono" style="color:${totalColor(total)}">${total}</div>
    </div>`;
  }).join('');
  staggerChildren(c);
}

// =================== GRÁFICO: PONTUAÇÃO POR RODADA ===================
// Total acumulado de cada jogador "como se a temporada tivesse terminado" em
// cada rodada já criada (fechada ou a atual, em andamento) — inclui o bônus
// de Líder de Rodadas recalculado no ponto de cada rodada, pra bater
// exatamente com o número mostrado no Ranking quando chega no último ponto.
function computeSeasonProgression(){
  const save = cur();
  const n = save.currentGame.rounds.length;
  const series = {}; save.players.forEach(p=> series[p] = []);
  for(let i=0; i<n; i++){
    // Bônus de Líder de Rodadas só existe a partir da 10ª rodada (i===9) —
    // antes disso ninguém recebe, nem no gráfico.
    let leadersSoFar = [];
    if(i+1 >= MAX_ROUNDS){
      const counts = {}; save.players.forEach(p=> counts[p] = 0);
      for(let r=0; r<=i; r++){
        save.players.forEach(p=>{
          const pdata = save.currentGame.rounds[r][p];
          if(pdata && pdata[IDX_MELHOR_RANKING]) counts[p] = (counts[p]||0) + 1;
        });
      }
      let max = 0; save.players.forEach(p=>{ if(counts[p] > max) max = counts[p]; });
      leadersSoFar = max>0 ? save.players.filter(p=> counts[p]===max) : [];
    }
    save.players.forEach(p=>{
      let total = 0;
      for(let r=0; r<=i; r++) total += roundScore(p, r);
      if(leadersSoFar.includes(p)) total += SCORE_ICONS[IDX_ROUND_LEADER].val;
      series[p].push(total);
    });
  }
  return series;
}
function renderSeasonLineChart(){
  const save = cur();
  const svg = document.getElementById('seasonChart');
  const legendEl = document.getElementById('seasonChartLegend');
  const shell = document.getElementById('seasonChartShell');
  if(!svg) return;
  svg.innerHTML = '';
  const prevMsg = shell.querySelector('.season-chart-msg');
  if(prevMsg) prevMsg.remove();

  if(!save.players.length){
    legendEl.innerHTML = '<div class="empty-state">Cadastre os técnicos pra ver a evolução da pontuação.</div>';
    return;
  }
  const series = computeSeasonProgression();
  const n = save.currentGame.rounds.length;
  const players = save.players;

  if(seasonChartFocus && !players.includes(seasonChartFocus)) seasonChartFocus = null;

  legendEl.innerHTML = players.map((p,i)=>{
    const last = series[p][series[p].length-1];
    const hex = PLAYER_CHART_COLORS[i % PLAYER_CHART_COLORS.length];
    const dimmed = seasonChartFocus && seasonChartFocus !== p;
    return `<div class="season-chart-legend-item ${dimmed?'dimmed':''}" onclick="toggleSeasonChartFocus('${escapeAttr(p)}')" title="Clique pra ver só ${escapeAttr(p)}"><span class="season-chart-legend-dot" style="background:${hex}"></span><b>${escapeHtml(p)}</b><span class="score" style="color:${hex}">${last>0?'+':''}${last}</span></div>`;
  }).join('');

  if(n < 2){
    const msg = document.createElement('div');
    msg.className = 'empty-state season-chart-msg';
    msg.textContent = 'Precisa de pelo menos 2 rodadas pra desenhar a evolução.';
    shell.appendChild(msg);
    return;
  }

  const W = 900, H = 260, padL = 40, padR = 46, padT = 16, padB = 28;
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const allVals = players.reduce((acc,p)=> acc.concat(series[p]), []);
  const rawMax = Math.max(0, Math.max.apply(null, allVals));
  const rawMin = Math.min(0, Math.min.apply(null, allVals));
  // Eixo Y em degraus fixos em vez de "encaixar sob medida" no valor atual —
  // assim o quadro não fica se esticando/encolhendo toda hora e a régua
  // vertical sempre é redonda e fácil de ler. Lado positivo anda de 50 em 50
  // (0–50 por padrão, vira 100, 150...); lado negativo anda de 10 em 10
  // (0 a -10 por padrão, desce pra -20, -30... conforme precisar) — os
  // eventos negativos do jogo são bem menores em módulo que os positivos.
  const POS_STEP = 50, NEG_STEP = 10;
  const max = Math.max(POS_STEP, Math.ceil(rawMax/POS_STEP)*POS_STEP);
  const min = Math.min(-NEG_STEP, Math.floor(rawMin/NEG_STEP)*NEG_STEP);

  // Eixo X sempre representa as 10 rodadas da temporada, fixo — a linha só
  // "anda" até onde a temporada já chegou (n), o resto do eixo já fica
  // desenhado esperando (senão a linha esticava pra preencher o espaço todo
  // com só 2 pontos, o que ficava estranho).
  const x = (i)=> padL + (innerW * i / (MAX_ROUNDS-1));
  const y = (v)=> padT + innerH * (1 - (v - min) / (max - min));

  const svgNs = 'http://www.w3.org/2000/svg';
  function el(tag, attrs){
    const e = document.createElementNS(svgNs, tag);
    for(const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function drawGridLine(v){
    const yy = y(v);
    svg.appendChild(el('line', {x1:padL, x2:W-padR, y1:yy, y2:yy, class:'season-chart-grid'}));
    const lbl = el('text', {x:padL-8, y:yy+3, class:'season-chart-axis', 'text-anchor':'end'});
    lbl.textContent = Math.round(v);
    svg.appendChild(lbl);
  }
  for(let v = POS_STEP; v <= max; v += POS_STEP) drawGridLine(v);
  for(let v = -NEG_STEP; v >= min; v -= NEG_STEP) drawGridLine(v);
  // Linha do zero em destaque — é a referência mais importante do gráfico
  // (acima dela = ganhando pontos, abaixo = no vermelho).
  const y0 = y(0);
  svg.appendChild(el('line', {x1:padL, x2:W-padR, y1:y0, y2:y0, class:'season-chart-zero'}));
  const zeroLbl = el('text', {x:padL-8, y:y0+3, class:'season-chart-axis season-chart-zero-label', 'text-anchor':'end'});
  zeroLbl.textContent = '0';
  svg.appendChild(zeroLbl);

  // Eixo X completo (R1..R10), sempre — independente de quantas rodadas já rolaram.
  for(let i=0; i<MAX_ROUNDS; i++){
    const lbl = el('text', {x:x(i), y:H-8, class:'season-chart-axis', 'text-anchor':'middle'});
    lbl.textContent = 'R'+(i+1);
    svg.appendChild(lbl);
  }

  players.forEach((p,pi)=>{
    if(seasonChartFocus && seasonChartFocus !== p) return; // isolado: só desenha o jogador focado
    const hex = PLAYER_CHART_COLORS[pi % PLAYER_CHART_COLORS.length];
    const d = series[p].map((v,i)=> (i===0?'M':'L') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
    svg.appendChild(el('path', {d, class:'season-chart-line', stroke:hex}));
    series[p].forEach((v,i)=>{
      svg.appendChild(el('circle', {cx:x(i), cy:y(v), r:4.5, fill:hex, class:'season-chart-dot'}));
    });
    const lastI = n-1;
    const ly = y(series[p][lastI]);
    const nameLbl = el('text', {x:x(lastI)+10, y:ly-7, class:'season-chart-endname', fill:hex});
    nameLbl.textContent = p;
    svg.appendChild(nameLbl);
    const lastV = series[p][lastI];
    const valLbl = el('text', {x:x(lastI)+10, y:ly+10, class:'season-chart-endval', fill:hex});
    valLbl.textContent = (lastV>0?'+':'') + lastV;
    svg.appendChild(valLbl);
  });

  const crosshair = el('line', {x1:padL, x2:padL, y1:padT, y2:H-padB, class:'season-chart-crosshair'});
  svg.appendChild(crosshair);
  // A área de hover só cobre até onde a temporada já chegou (não faz sentido
  // "passar o mouse" numa rodada que ainda não aconteceu).
  const hitWidth = Math.max(1, x(n-1) - padL);
  const hitRect = el('rect', {x:padL, y:padT, width:hitWidth, height:innerH, fill:'transparent'});
  svg.appendChild(hitRect);

  const tooltip = document.getElementById('seasonChartTooltip');
  hitRect.addEventListener('mousemove', (e)=>{
    const rect = svg.getBoundingClientRect();
    const scaleX = W / rect.width;
    const mx = (e.clientX - rect.left) * scaleX;
    let idx = Math.round((mx - padL) / (innerW/(MAX_ROUNDS-1)));
    idx = Math.max(0, Math.min(n-1, idx));
    const cx = x(idx);
    crosshair.setAttribute('x1', cx); crosshair.setAttribute('x2', cx);
    crosshair.style.opacity = 1;

    const rowsHtml = players.filter(p=> !seasonChartFocus || seasonChartFocus===p).map(p=>{
      const pi = players.indexOf(p);
      const hex = PLAYER_CHART_COLORS[pi % PLAYER_CHART_COLORS.length];
      const v = series[p][idx];
      return `<div class="tt-row"><span class="dot" style="background:${hex}"></span>${escapeHtml(p)}<span class="val" style="color:${hex}">${v>0?'+':''}${v}</span></div>`;
    }).join('');
    tooltip.innerHTML = `<div class="tt-head">RODADA ${idx+1}</div>${rowsHtml}`;
    tooltip.style.opacity = 1;

    const shellRect = shell.getBoundingClientRect();
    const px = (cx/W)*shellRect.width;
    const py = (padT/H)*shellRect.height;
    const ttW = 150;
    const left = Math.min(Math.max(px - ttW/2, 4), shellRect.width - ttW - 4);
    tooltip.style.left = left + 'px';
    tooltip.style.top = Math.max(py - 10, 4) + 'px';
  });
  hitRect.addEventListener('mouseleave', ()=>{
    crosshair.style.opacity = 0;
    tooltip.style.opacity = 0;
  });
}

// =================== ESTATÍSTICAS GENÉRICAS POR EVENTO ===================
// Conta, para cada jogador, quantas vezes cada um dos 13 eventos aconteceu.
// Quem venceu a rodada — só existe vencedor quando alguém realmente abre
// vantagem (pontuação > 0 e sem empate no topo). Empate (inclusive 0 a 0,
// já que todo mundo começa zerado) não gera vencedor.
function computeRoundWinner(roundIdx, players){
  let best = -Infinity, bestP = null, tie = false;
  players.forEach(p=>{
    const rs = roundScore(p, roundIdx);
    if(rs > best){ best = rs; bestP = p; tie = false; }
    else if(rs === best){ tie = true; }
  });
  if(best <= 0 || tie) return null;
  return bestP;
}

// Café com leite = técnico que, na temporada, NUNCA marcou Campeão da
// Primeira Divisão (índice 0) nem Campeão da Taça (índice 1) — em nenhuma
// rodada. Não tem nada a ver com pontuação por rodada.
function computeCafeCandidates(rounds, players){
  return players.filter(p=> !rounds.some(r=> r[p] && (r[p][0] || r[p][1])));
}

function computeLiveSeasonStats(){
  const save = cur();
  const stats = {};
  save.players.forEach(p=> stats[p] = { events: SCORE_ICONS.map(()=>0), roundWins:0, penaltyTotal:0, distritalTotal:0, demitidoTotal:0, chamadoTotal:0, dobradinhaLive:false });
  save.currentGame.rounds.forEach((r,idx)=>{
    save.players.forEach(p=>{
      const pdata = r[p] || {};
      SCORE_ICONS.forEach((s,i)=>{ stats[p].events[i] += Number(pdata[i])||0; });
      // Dobradinha só vale quando Campeão da Primeira Divisão (0) e Campeão da
      // Taça (1) foram marcados NA MESMA RODADA.
      if(pdata[0] && pdata[1]) stats[p].dobradinhaLive = true;
    });
    const rWinner = computeRoundWinner(idx, save.players);
    if(rWinner) stats[rWinner].roundWins++;
  });
  save.currentGame.penalties.forEach(r=> save.players.forEach(p=> stats[p].penaltyTotal += (r[p]||0)));
  save.currentGame.distrital.forEach(r=> save.players.forEach(p=> stats[p].distritalTotal += (r[p]||0)));
  // Demitido/Chamado: soma bruta de cliques na temporada (Demitido já inclui
  // o "1º Demitido" sincronizado — é a contagem real de quantas vezes cada
  // técnico foi demitido, não a pontuação).
  save.currentGame.demitido.forEach(r=> save.players.forEach(p=> stats[p].demitidoTotal += (r[p]||0)));
  save.currentGame.chamado.forEach(r=> save.players.forEach(p=> stats[p].chamadoTotal += (r[p]||0)));
  return stats;
}

// Gera cards de ranking genéricos (um por evento), usando um mapa
// {jogador: [contagem por índice de evento]}.
function buildEventRankingCards(perPlayerEvents, playersUniverse){
  const cards = [];
  SCORE_ICONS.forEach((s,idx)=>{
    if(idx===5 || idx===6 || idx===IDX_ROUND_LEADER) return; // pênalti/distrital/líder de rodadas têm cards dedicados
    let bestP='—', bestV=0;
    playersUniverse.forEach(p=>{
      const v = (perPlayerEvents[p] && perPlayerEvents[p][idx]) || 0;
      if(v > bestV){ bestV = v; bestP = p; }
    });
    cards.push({icon:s.icon, anim:s.anim, label:s.label, name: bestV>0?bestP:'—', val:bestV});
  });
  return cards;
}
function renderGenericCards(cards){
  return cards.map(cd=>`
    <div class="record-card">
      <div class="record-icon ${cd.anim}">${cd.icon}</div>
      <div><div class="record-label">${cd.label.toUpperCase()}</div><div class="record-name">${escapeHtml(cd.name)}</div>${cd.val!=null?`<div class="record-val">${cd.val}</div>`:''}</div>
    </div>`).join('');
}

function renderSeasonAwards(){
  const save = cur();
  const c = document.getElementById('seasonAwardsGrid');
  if(!save.players.length){ c.innerHTML = '<div class="empty-state">Cadastre os técnicos para desbloquear os prêmios da temporada.</div>'; return; }

  const stats = computeLiveSeasonStats();
  // Empate no topo mostra TODOS os empatados (mesma regra do Rei do
  // Pênalti/Distrital) — antes só mostrava um nome arbitrário.
  const bestBy = (key)=>{
    let max = 0;
    save.players.forEach(p=>{ if(stats[p][key] > max) max = stats[p][key]; });
    const winners = save.players.filter(p=> stats[p][key] === max && max > 0);
    return { names: winners.length ? winners.join(' & ') : '—', val: max };
  };
  const leaderRound = bestBy('roundWins');
  const leaderPen = bestBy('penaltyTotal');
  const leaderDist = bestBy('distritalTotal');
  const leaderDemitido = bestBy('demitidoTotal');
  const leaderChamado = bestBy('chamadoTotal');
  // Quem foi coroado Rei do Pênalti/Distrital MAIS VEZES ao longo da temporada
  // (contagem de rodadas vencidas naquele quesito) — não confundir com o total
  // bruto de pênaltis/distritais batidos, que é o card "(acumulado)" abaixo.
  const bestByEventCount = (idx)=>{
    let max = 0;
    save.players.forEach(p=>{ if(stats[p].events[idx] > max) max = stats[p].events[idx]; });
    const winners = save.players.filter(p=> stats[p].events[idx] === max && max > 0);
    return { names: winners.length ? winners.join(' & ') : '—', val: max };
  };
  const penWins = bestByEventCount(IDX_PEN);
  const distWins = bestByEventCount(IDX_DIST);
  const cafeCandidates = computeCafeCandidates(save.currentGame.rounds, save.players);
  const roundLeaders = computeRoundLeaders();
  const bonusVal = SCORE_ICONS[IDX_ROUND_LEADER].val;

  const dedicated = [
    {icon:'🏅', anim:'anim-spin-slow', label:'Líder de rodadas até agora', name: leaderRound.names, val: leaderRound.val>0? leaderRound.val : null},
    {icon:'🥇', anim:'anim-shine',     label:`Bônus de liderança (+${bonusVal} pts)`, name: roundLeaders.length? roundLeaders.join(' & ') : '—', val: roundLeaders.length? bonusVal : null},
    {icon:'⚽', anim:'anim-spin',      label:'Rei do Pênalti (temporada)', name: penWins.names, val: penWins.val>0? penWins.val : null},
    {icon:'⚽', anim:'anim-spin',      label:'Pênaltis (acumulado)', name: leaderPen.names, val: leaderPen.val>0? leaderPen.val : null},
    {icon:'🎁', anim:'anim-bounce',    label:'Rei do Distrital (temporada)', name: distWins.names, val: distWins.val>0? distWins.val : null},
    {icon:'🎁', anim:'anim-bounce',    label:'Distrital (acumulado)', name: leaderDist.names, val: leaderDist.val>0? leaderDist.val : null},
    {icon:'❌', anim:'anim-wiggle',    label:'+ demitido da temporada', name: leaderDemitido.names, val: leaderDemitido.val>0? leaderDemitido.val : null},
    {icon:'📞', anim:'anim-bounce',    label:'+ chamado pra assumir o time', name: leaderChamado.names, val: leaderChamado.val>0? leaderChamado.val : null},
  ];

  const perPlayerEvents = {}; save.players.forEach(p=> perPlayerEvents[p] = stats[p].events);
  const generic = buildEventRankingCards(perPlayerEvents, save.players);

  let html = renderGenericCards(dedicated) + renderGenericCards(generic);

  html += `<div class="record-card">
      <div class="record-icon anim-steam">☕</div>
      <div><div class="record-label">CAFÉ COM LEITE (SE FECHASSE AGORA)</div><div class="record-name" style="font-size:13px;">${cafeCandidates.length? escapeHtml(cafeCandidates.join(', ')) : 'Ninguém — todos já foram campeões da 1ª Divisão ou da Taça'}</div></div>
    </div>`;

  c.innerHTML = html;
  staggerChildren(c);
}

// =================== REI DA DOBRADINHA (área em destaque) ===================
// Só conta como dobradinha quando o técnico marcou Campeão da Primeira Divisão
// E Campeão da Taça NA MESMA RODADA — não vale ter feito um numa rodada e o
// outro em rodada diferente da mesma temporada.
function renderDobradinhaBanner(){
  const save = cur();
  const box = document.getElementById('dobradinhaBanner');
  if(!box) return;
  if(!save.players.length){
    box.innerHTML = `
      <div class="eyebrow" style="margin-bottom:6px;">👑 O REI DA DOBRADINHA</div>
      <div class="section-sub" style="margin:0;">Cadastre os técnicos para desbloquear.</div>`;
    return;
  }
  const stats = computeLiveSeasonStats();
  const dobraLive = save.players.filter(p=> stats[p].dobradinhaLive);
  box.innerHTML = `
    <div class="eyebrow" style="margin-bottom:6px;">👑 O REI DA DOBRADINHA</div>
    <div class="dobradinha-name">${dobraLive.length ? escapeHtml(dobraLive.join(' · ')) : '— Ninguém ainda —'}</div>
    <div class="section-sub" style="margin:8px 0 0;max-width:640px;">Só vale quando o técnico marca <b>Campeão da Primeira Divisão</b> e <b>Campeão da Taça</b> na mesma rodada.</div>`;
}

// =================== FINALIZAR TEMPORADA (automático ao fechar a rodada 10) ===================
function archiveSeason(){
  const save = cur();
  const scores = {}; save.players.forEach(p=> scores[p] = playerTotal(p));
  const penalties = {}; save.players.forEach(p=>{ let t=0; save.currentGame.penalties.forEach(r=> t += (r[p]||0)); penalties[p]=t; });
  const distrital = {}; save.players.forEach(p=>{ let t=0; save.currentGame.distrital.forEach(r=> t += (r[p]||0)); distrital[p]=t; });
  const demitido = {}; save.players.forEach(p=>{ let t=0; save.currentGame.demitido.forEach(r=> t += (r[p]||0)); demitido[p]=t; });
  const chamado = {}; save.players.forEach(p=>{ let t=0; save.currentGame.chamado.forEach(r=> t += (r[p]||0)); chamado[p]=t; });

  let winner = '', winnerScore = -Infinity;
  save.players.forEach(p=>{ if(scores[p] > winnerScore){ winnerScore = scores[p]; winner = p; } });

  const roundWins = {}; save.players.forEach(p=> roundWins[p] = 0);
  save.currentGame.rounds.forEach((r,idx)=>{
    const rWinner = computeRoundWinner(idx, save.players);
    if(rWinner) roundWins[rWinner] = (roundWins[rWinner]||0) + 1;
  });
  const cafePlayers = computeCafeCandidates(save.currentGame.rounds, save.players);
  const cafe = cafePlayers.length ? cafePlayers.join(', ') : '';

  let reiPen='', reiPenTotal=0; save.players.forEach(p=>{ if(penalties[p]>reiPenTotal){ reiPenTotal=penalties[p]; reiPen=p; } });
  let reiDist='', reiDistTotal=0; save.players.forEach(p=>{ if(distrital[p]>reiDistTotal){ reiDistTotal=distrital[p]; reiDist=p; } });
  let maisDemitido='', maisDemitidoTotal=0; save.players.forEach(p=>{ if(demitido[p]>maisDemitidoTotal){ maisDemitidoTotal=demitido[p]; maisDemitido=p; } });
  let maisChamado='', maisChamadoTotal=0; save.players.forEach(p=>{ if(chamado[p]>maisChamadoTotal){ maisChamadoTotal=chamado[p]; maisChamado=p; } });

  const game = {
    id: Date.now(), gameNum: save.games.length + 1, players: [...save.players],
    scores, penalties, distrital, demitido, chamado, roundWins, winner, cafe,
    reiPen, reiPenTotal, reiDist, reiDistTotal,
    maisDemitido, maisDemitidoTotal, maisChamado, maisChamadoTotal,
    rounds: JSON.parse(JSON.stringify(save.currentGame.rounds)),
    date: new Date().toLocaleDateString('pt-BR')
  };
  save.games.push(game);
  // Registra no Hall da Fama (global, permanente) o que essa temporada
  // acabou de garantir — isso nunca mais some, mesmo se esse jogo for
  // resetado ou apagado depois.
  mergeHallOfFame(state, deriveHallEntriesForSave(save));

  const newRound = {}; save.players.forEach(p=> newRound[p] = {});
  const newPen = {}; save.players.forEach(p=> newPen[p] = 0);
  const newDist = {}; save.players.forEach(p=> newDist[p] = 0);
  const newCleina = {}; save.players.forEach(p=> newCleina[p] = 1);
  const newChamado = {}; save.players.forEach(p=> newChamado[p] = 0);
  const newDemitido = {}; save.players.forEach(p=> newDemitido[p] = 0);
  save.currentGame = { rounds:[newRound], penalties:[newPen], distrital:[newDist], cleina:[newCleina], chamado:[newChamado], demitido:[newDemitido], currentRound:0 };
  saveState();

  hideRoundBanner();
  renderAll();
  renderSeasonEndBanner(game);
  openSeasonEndModal(game);
}

// =================== MODAL: TEMPORADA ENCERRADA ===================
// Em vez de só sumir com um toast e pular a tela sozinho, pergunta pro
// usuário o que ele quer fazer: ver os resultados agora, continuar jogando
// direto, ou já sincronizar/fazer backup dos dados na planilha.
function openSeasonEndModal(game){
  const text = document.getElementById('modalSeasonEndText');
  if(text) text.textContent = `A Temporada ${game.gameNum} acabou de ser encerrada automaticamente. Campeão: ${game.winner} 🏆`;
  const nameEl = document.getElementById('trophyWinnerName');
  if(nameEl) nameEl.textContent = `👑 ${game.winner}`;
  openModal('modalSeasonEnd');
  // Reinicia a animação da taça toda vez que o modal abre (senão, como o
  // elemento já existe no DOM, a animação CSS só rodaria na primeira vez).
  const trophyImg = document.querySelector('#trophyReveal .trophy-img');
  if(trophyImg){ trophyImg.style.animation = 'none'; void trophyImg.offsetWidth; trophyImg.style.animation = ''; }
  const nameAnim = document.getElementById('trophyWinnerName');
  if(nameAnim){ nameAnim.style.animation = 'none'; void nameAnim.offsetWidth; nameAnim.style.animation = ''; }
  spawnConfetti();
}

// Gera confete de verdade caindo dentro da div do troféu — cada pedacinho é
// um <div> colorido, posição/cor/tempo de queda aleatórios, some sozinho no
// final da animação.
function spawnConfetti(){
  const layer = document.getElementById('confettiLayer');
  if(!layer) return;
  layer.innerHTML = '';
  const colors = ['#F2C230', '#12B15C', '#8FD3FF', '#FF5A62', '#E8A6FF', '#ffffff'];
  const count = 42;
  for(let i=0;i<count;i++){
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = (Math.random()*100) + '%';
    piece.style.background = colors[i % colors.length];
    piece.style.width = (5 + Math.random()*4) + 'px';
    piece.style.height = (10 + Math.random()*8) + 'px';
    piece.style.animationDuration = (1.4 + Math.random()*1.4) + 's';
    piece.style.animationDelay = (Math.random()*0.5) + 's';
    piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
    layer.appendChild(piece);
  }
  clearTimeout(spawnConfetti._t);
  spawnConfetti._t = setTimeout(()=>{ layer.innerHTML = ''; }, 3200);
}
function seasonEndViewResults(){
  closeModal('modalSeasonEnd');
  document.getElementById('historico').scrollIntoView({behavior:'smooth', block:'start'});
}
function seasonEndDismiss(){
  closeModal('modalSeasonEnd');
}
function seasonEndSyncBackup(){
  closeModal('modalSeasonEnd');
  syncNow(true);
}

// Escreve na tela (não é só um toast que some) que a temporada acabou e quem
// foi o campeão — fica lá em cima de "Todos os Tempos", bem em cima do
// Pódio, pra ficar óbvio que a temporada realmente terminou e pra onde foram
// os resultados dela.
function renderSeasonEndBanner(game){
  const box = document.getElementById('seasonEndBanner');
  if(!box) return;
  box.style.display = 'block';
  box.innerHTML = `
    <div class="headline">🏆 ACABOU A TEMPORADA ${game.gameNum} — CAMPEÃO: ${escapeHtml(game.winner).toUpperCase()}</div>
    <div class="sub">Confira o pódio e os recordes dessa temporada logo abaixo. A Rodada 1 da Temporada ${game.gameNum + 1} já está te esperando lá em "Rodada".</div>`;
}

// =================== DOBRADINHA (Taça + 1ª Divisão na mesma temporada) ===================
// Conta, por jogador, em quantas temporadas ele fez a dobradinha — Campeão da
// Primeira Divisão + Campeão da Taça NA MESMA RODADA (não vale numa rodada e
// no outro em rodada diferente da mesma temporada).
function computeDobradinhas(save){
  const counts = {}; save.players.forEach(p=> counts[p] = 0);
  save.games.forEach(g=>{
    g.players.forEach(p=>{
      const hit = g.rounds.some(r=> r[p] && r[p][0] && r[p][1]);
      if(hit) counts[p] = (counts[p]||0) + 1;
    });
  });
  return counts;
}

// Contagem de eventos por jogador somando TODAS as temporadas já finalizadas.
function computeAllTimeEventCounts(save, playersUniverse){
  const counts = {}; playersUniverse.forEach(p=> counts[p] = SCORE_ICONS.map(()=>0));
  save.games.forEach(g=> g.rounds.forEach(r=> playersUniverse.forEach(p=>{
    if(r[p]) SCORE_ICONS.forEach((s,i)=>{ counts[p][i] += Number(r[p][i])||0; });
  })));
  return counts;
}

// =================== TODOS OS TEMPOS ===================
function renderAllTime(){ renderReiShowcase(); renderPodium(); renderRecords(); renderCafeReport(); renderSeasonsGrid(); }

// =================== SKILL TREE (protótipo) ===================
// Cada técnico ganha um emoji fixo (baseado no nome, sempre o mesmo — não
// precisa escolher nada ao cadastrar). A árvore tem 3 ramos: Básico (laranja),
// Médio (prata) e Difícil (dourado), calculados em cima de dados reais do
// jogo ativo — nada aqui é marcado manualmente.
const AVATAR_EMOJIS = ['😀','😎','🤓','🧐','😏','🙂','😄','🤠','😇','🥸','😌','🤨','😆','🙃','😉','🫡','😜','🤗','😺','🤩'];
function playerEmoji(name){
  let h = 0;
  for(let i=0;i<String(name).length;i++) h = (h*31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_EMOJIS[h % AVATAR_EMOJIS.length];
}

const SKILL_HUB = {x:430, y:300, r:54};
const SKILL_NODES = [
  {id:'b1', tier:'basico',  x:250, y:150, r:36, icon:'🍸', label:'Campeão da Taça',    check:s=> s.tacas>0},
  {id:'b2', tier:'basico',  x:120, y:190, r:36, icon:'🥇', label:'Venceu uma Rodada',  check:s=> s.roundWinsTotal>0},
  {id:'b3', tier:'basico',  x:90,  y:320, r:36, icon:'👆', label:'Subiu na 1ª Rodada',  check:s=> s.subiu>0},
  {id:'b4', tier:'basico',  x:160, y:440, r:36, icon:'⬆️', label:'Melhor do Ranking',  check:s=> s.melhorRanking>0},

  {id:'m1', tier:'medio',   x:610, y:150, r:36, icon:'🤝', label:'Dobradinha',         check:s=> s.dobradinhas>0},
  {id:'m2', tier:'medio',   x:740, y:200, r:36, icon:'👑', label:'Bicampeão',          check:s=> s.titulos>=2},
  {id:'m3', tier:'medio',   x:720, y:330, r:36, icon:'📊', label:'Top 3 Geral',        check:s=> s.rankGeralPos>0 && s.rankGeralPos<=3},

  {id:'d1', tier:'dificil', x:340, y:460, r:38, icon:'🤝👑', label:'Rei da Dobradinha', check:s=> s.reiDobradinha},
  {id:'d2', tier:'dificil', x:430, y:510, r:38, icon:'🏛️', label:'Maior Campeão',      check:s=> s.maiorCampeao},
  {id:'d3', tier:'dificil', x:520, y:460, r:38, icon:'👑', label:'Rei do Elifoot',     check:s=> s.reiElifoot},
];
const SKILL_EDGES = [
  ['hub','b1'],['b1','b2'],['b2','b3'],['b3','b4'],
  ['hub','m1'],['m1','m2'],['m2','m3'],
  ['hub','d1'],['d1','d2'],['d2','d3'],
];

let selectedSkillPlayer = null;

function computeSkillStats(p){
  const save = cur();
  let tacas=0, titulos=0, roundWinsTotal=0, subiu=0, melhorRanking=0;
  save.games.forEach(g=>{
    if(g.winner===p) titulos++;
    roundWinsTotal += (g.roundWins && g.roundWins[p]) || 0;
    g.rounds.forEach(r=>{ if(r[p]){ tacas += Number(r[p][1])||0; if(r[p][8]) subiu++; if(r[p][9]) melhorRanking++; } });
  });
  save.currentGame.rounds.forEach(r=>{ if(r[p]){ tacas += Number(r[p][1])||0; if(r[p][8]) subiu++; if(r[p][9]) melhorRanking++; } });

  const dobraCounts = computeDobradinhas(save);
  const dobradinhas = dobraCounts[p] || 0;

  const everPlayers = Array.from(new Set([...save.players, ...save.games.flatMap(g=>g.players)]));
  const ranked = [...everPlayers].sort((a,b)=> allTimeTotalPoints(b,save) - allTimeTotalPoints(a,save));
  const rankGeralPos = ranked.indexOf(p) + 1;

  const compareStats = computeAllTimeCompareStats(save, everPlayers);
  const biggest = computeBiggestChampion(everPlayers, compareStats);
  const maiorCampeao = biggest === p;

  ensureHallOfFame(state);
  const reiElifoot = state.hallOfFame.reiElifoot.some(e=> e.saveId===save.id && e.name===p);
  const reiDobradinha = state.hallOfFame.reiDobradinha.some(e=> e.saveId===save.id && e.name===p);

  return { tacas, titulos, roundWinsTotal, subiu, melhorRanking, dobradinhas, rankGeralPos, maiorCampeao, reiElifoot, reiDobradinha };
}

function renderSkillTreePlayers(){
  const save = cur();
  const box = document.getElementById('skilltreePlayers');
  if(!box) return;
  if(!save.players.length){
    box.innerHTML = '<div class="empty-state">Cadastre os técnicos pra ver a árvore.</div>';
    selectedSkillPlayer = null;
    return;
  }
  if(!selectedSkillPlayer || !save.players.includes(selectedSkillPlayer)) selectedSkillPlayer = save.players[0];
  box.innerHTML = save.players.map(p=>`
    <button class="skilltree-chip ${p===selectedSkillPlayer?'active':''}" onclick="selectSkillPlayer('${escapeAttr(p)}')">
      <span class="skilltree-chip-emoji">${playerEmoji(p)}</span> ${escapeHtml(p)}
    </button>`).join('');
}
function selectSkillPlayer(p){
  selectedSkillPlayer = p;
  renderSkillTreePlayers();
  renderSkillTree(p);
}
function renderSkillTree(p){
  const wrap = document.getElementById('skilltreeWrap');
  if(!wrap) return;
  const save = cur();
  if(!save.players.length || !p){ wrap.innerHTML=''; return; }
  const stats = computeSkillStats(p);

  const pointsById = { hub: SKILL_HUB };
  SKILL_NODES.forEach(n=> pointsById[n.id] = n);

  const linesSvg = SKILL_EDGES.map(([a,b])=>{
    const pa = pointsById[a], pb = pointsById[b];
    return `<line x1="${pa.x}" y1="${pa.y}" x2="${pb.x}" y2="${pb.y}" class="skill-edge"/>`;
  }).join('');

  const nodesHtml = SKILL_NODES.map(n=>{
    const unlocked = !!n.check(stats);
    return `<div class="skill-node tier-${n.tier} ${unlocked?'unlocked':'locked'}"
      style="left:${n.x}px;top:${n.y}px;width:${n.r*2}px;height:${n.r*2}px;"
      title="${escapeAttr(n.label + (unlocked?' — desbloqueada':' — bloqueada'))}">
      <span class="skill-node-icon">${unlocked ? n.icon : '🔒'}</span>
    </div>`;
  }).join('');

  wrap.innerHTML = `
    <div class="skilltree-canvas">
      <svg class="skilltree-svg" viewBox="0 0 860 560" preserveAspectRatio="xMidYMid meet">${linesSvg}</svg>
      <div class="skill-node skill-hub" style="left:${SKILL_HUB.x}px;top:${SKILL_HUB.y}px;width:${SKILL_HUB.r*2}px;height:${SKILL_HUB.r*2}px;" title="${escapeAttr(p)}">
        <span class="skill-node-icon" style="font-size:34px;">${playerEmoji(p)}</span>
      </div>
      ${nodesHtml}
      <div class="skilltree-legend">
        <span class="chip" style="border-color:rgba(255,140,60,.5);color:#ff8c3c;">● Básico</span>
        <span class="chip" style="border-color:rgba(200,210,224,.5);color:#c8d2e0;">● Médio</span>
        <span class="chip" style="border-color:rgba(242,194,48,.5);color:var(--gold);">● Difícil</span>
      </div>
    </div>`;
}

// =================== HALL DA FAMA (render) ===================
function renderHallOfFame(){
  ensureHallOfFame(state);
  const hof = state.hallOfFame;

  const reiBox = document.getElementById('hofReiElifoot');
  if(reiBox){
    reiBox.innerHTML = hof.reiElifoot.length
      ? [...hof.reiElifoot].reverse().map(e=>`
        <div class="hof-entry">
          <span class="hof-name">👑 ${escapeHtml(e.name)}</span>
          <span class="hof-meta">${escapeHtml(e.saveName)} · Temporada ${e.seasonNum} · ${escapeHtml(e.date)}</span>
        </div>`).join('')
      : '<div class="empty-state">Ninguém alcançou o trono ainda, em nenhum jogo.</div>';
    staggerChildren(reiBox);
  }

  const dobraBox = document.getElementById('hofReiDobradinha');
  if(dobraBox){
    dobraBox.innerHTML = hof.reiDobradinha.length
      ? [...hof.reiDobradinha].reverse().map(e=>`
        <div class="hof-entry">
          <span class="hof-name">🤝👑 ${escapeHtml(e.name)}</span>
          <span class="hof-meta">${e.count}x na mesma temporada · ${escapeHtml(e.saveName)} · Temporada ${e.seasonNum} · ${escapeHtml(e.date)}</span>
        </div>`).join('')
      : '<div class="empty-state">Ninguém fez 2 dobradinhas na mesma temporada ainda — é bem difícil.</div>';
    staggerChildren(dobraBox);
  }

  const cafeBox = document.getElementById('hofCafe');
  if(cafeBox){
    cafeBox.innerHTML = hof.cafeComLeite.length
      ? [...hof.cafeComLeite].reverse().slice(0,40).map(e=>`
        <div class="hof-entry small">
          <span class="hof-name" style="color:var(--danger);">☕ ${escapeHtml(e.name)}</span>
          <span class="hof-meta">${escapeHtml(e.saveName)} · Temporada ${e.seasonNum} · ${escapeHtml(e.date)}</span>
        </div>`).join('')
      : '<div class="empty-state">Nenhum café com leite registrado ainda.</div>';
    staggerChildren(cafeBox);
  }
}

// Retorna TODAS as coroações já ocorridas (não só a primeira). Uma coroação
// acontece no exato momento em que um técnico completa 3 temporadas seguidas
// como campeão — se ele continuar vencendo depois disso, não gera uma nova
// coroação (é o mesmo reinado). Se a sequência quebrar e, mais tarde, alguém
// (o mesmo técnico ou outro) emendar 3 vitórias seguidas de novo, isso conta
// como uma nova coroação, com sua própria data.
function computeAllReiElifoot(){
  const save = cur();
  const events = [];
  let streakPlayer = null, streakCount = 0;
  save.games.forEach(g=>{
    if(g.winner === streakPlayer){ streakCount++; } else { streakPlayer = g.winner; streakCount = 1; }
    if(streakCount === 3){ events.push({ name: streakPlayer, date: g.date, gameNum: g.gameNum }); }
  });
  return events;
}

function renderReiShowcase(){
  const save = cur();
  const box = document.getElementById('reiShowcaseContent');
  const reis = computeAllReiElifoot();
  if(reis.length){
    const ordered = [...reis].reverse();
    const entriesHtml = ordered.map(r=>`
      <div class="rei-showcase-entry">
        <span class="rei-showcase-crown">👑</span>
        <span class="rei-showcase-entry-name">${escapeHtml(r.name)}</span>
        <span class="rei-showcase-entry-date">Temporada ${r.gameNum} · ${escapeHtml(r.date)}</span>
      </div>`).join('');
    box.innerHTML = `
      <div class="rei-showcase-eyebrow">👑 O PRÊMIO MÁXIMO${reis.length>1 ? ' · '+reis.length+' COROAÇÕES' : ''}</div>
      <div class="rei-showcase-list">${entriesHtml}</div>
      <div class="rei-showcase-desc">3 temporadas seguidas invicto no topo — é o que basta pra virar Rei do Elifoot.</div>`;
    staggerChildren(box.querySelector('.rei-showcase-list'));
  }else{
    const remaining = Math.max(0, 3 - save.games.length);
    box.innerHTML = `
      <div class="rei-showcase-eyebrow">👑 O PRÊMIO MÁXIMO · AINDA EM ABERTO</div>
      <div class="rei-showcase-locked">Ninguém alcançou o trono ainda</div>
      <div class="rei-showcase-desc">${remaining>0? 'Faltam pelo menos '+remaining+' temporada(s) para ser possível — é bem difícil mesmo.' : 'Precisa vencer 3 temporadas seguidas.'}</div>`;
  }
}

function renderPodium(){
  const save = cur();
  const stage = document.getElementById('podiumStage');
  if(!save.games.length){
    stage.innerHTML = '<div class="empty-state">O pódio aparece assim que a primeira temporada for finalizada.</div>';
    return;
  }
  const last = save.games[save.games.length - 1];
  const sorted = [...last.players].sort((a,b)=> last.scores[b] - last.scores[a]).slice(0,6);
  const medals = ['🥇','🥈','🥉','4º','5º','6º'];
  stage.innerHTML = sorted.map((p,i)=>{
    const rank = i + 1;
    const mood = rank===1 ? '😄' : rank<=3 ? '🙂' : '😔';
    return `<div class="podium-block rank-${rank}">
      <div class="podium-avatar-wrap">
        <div class="podium-avatar">${mood}</div>
        <div class="podium-medal-badge">${medals[i]}</div>
      </div>
      <div class="podium-name">${escapeHtml(p)}</div>
      <div class="podium-num mono">${last.scores[p]}</div>
    </div>`;
  }).join('');
  staggerChildren(stage);
}

function renderRecords(){
  const save = cur();
  const c = document.getElementById('recordsGrid');
  if(!save.games.length){ c.innerHTML = '<div class="empty-state">Nenhuma temporada finalizada ainda.</div>'; return; }

  const everPlayers = Array.from(new Set([...save.players, ...save.games.flatMap(g=>g.players)]));

  // recordes dedicados
  const titles = {}; everPlayers.forEach(p=> titles[p]=0);
  save.games.forEach(g=>{ if(titles[g.winner] !== undefined) titles[g.winner]++; });
  const bestTitles = Object.entries(titles).sort((a,b)=>b[1]-a[1])[0] || ['—',0];

  const cafes = {}; everPlayers.forEach(p=> cafes[p]=0);
  save.games.forEach(g=>{ if(g.cafe) g.cafe.split(', ').forEach(p=>{ if(cafes[p]!==undefined) cafes[p]++; }); });
  const bestCafe = Object.entries(cafes).sort((a,b)=>b[1]-a[1])[0] || ['—',0];

  const penaltys = {}; everPlayers.forEach(p=> penaltys[p]=0);
  save.games.forEach(g=> everPlayers.forEach(p=> penaltys[p] += (g.penalties[p]||0)));
  const bestPen = Object.entries(penaltys).sort((a,b)=>b[1]-a[1])[0] || ['—',0];

  const distritais = {}; everPlayers.forEach(p=> distritais[p]=0);
  save.games.forEach(g=> everPlayers.forEach(p=> distritais[p] += (g.distrital[p]||0)));
  const bestDist = Object.entries(distritais).sort((a,b)=>b[1]-a[1])[0] || ['—',0];

  const dobra = computeDobradinhas(save);
  const bestDobra = Object.entries(dobra).sort((a,b)=>b[1]-a[1])[0] || ['—',0];

  const dedicated = [
    {icon:'👑', anim:'anim-shine',  label:'Mais temporadas vencidas', name: bestTitles[1]>0?bestTitles[0]:'—', val: bestTitles[1]},
    {icon:'🤝', anim:'anim-bounce', label:'Mais Dobradinhas (Taça+1ªDiv)', name: bestDobra[1]>0?bestDobra[0]:'—', val: bestDobra[1]},
    {icon:'☕', anim:'anim-steam',  label:'Mais cafés com leite', name: bestCafe[1]>0?bestCafe[0]:'—', val: bestCafe[1]},
    {icon:'⚽', anim:'anim-spin',   label:'Maior Rei do Pênalti', name: bestPen[1]>0?bestPen[0]:'—', val: bestPen[1]},
    {icon:'🎁', anim:'anim-bounce', label:'Maior Rei do Distrital', name: bestDist[1]>0?bestDist[0]:'—', val: bestDist[1]},
  ];

  const eventCounts = computeAllTimeEventCounts(save, everPlayers);
  const generic = buildEventRankingCards(eventCounts, everPlayers);

  c.innerHTML = renderGenericCards(dedicated) + renderGenericCards(generic);
  staggerChildren(c);
}

// =================== RELATÓRIO: CAFÉ COM LEITE ===================
function renderCafeReport(){
  const save = cur();
  const headline = document.getElementById('cafeHeadline');
  const list = document.getElementById('cafeReportList');
  if(!save.games.length){
    headline.innerHTML = '<div class="empty-state">Nenhuma temporada finalizada ainda.</div>';
    list.innerHTML = '';
    return;
  }
  const everPlayers = Array.from(new Set([...save.players, ...save.games.flatMap(g=>g.players)]));
  const cafes = {}; everPlayers.forEach(p=> cafes[p]=0);
  const occurrences = [];
  save.games.forEach(g=>{
    if(g.cafe){
      g.cafe.split(', ').forEach(p=>{
        if(cafes[p]!==undefined) cafes[p]++;
        occurrences.push({name:p, gameNum:g.gameNum, date:g.date});
      });
    }
  });
  const best = Object.entries(cafes).sort((a,b)=>b[1]-a[1])[0] || ['—',0];

  headline.innerHTML = `<div class="cafe-headline">
    <div style="font-size:30px;" class="anim-steam">☕</div>
    <div><div class="record-label">MAIOR CAFÉ COM LEITE</div><div class="record-name" style="font-size:17px;">${best[1]>0?escapeHtml(best[0]):'—'}</div><div class="record-val">${best[1]} temporada(s)</div></div>
  </div>`;

  if(!occurrences.length){
    list.innerHTML = '<div class="empty-state">Ninguém ficou de café com leite até agora — todo mundo já venceu alguma rodada em toda temporada.</div>';
    return;
  }
  list.innerHTML = occurrences.reverse().map(o=>
    `<div class="cafe-item"><span>☕ <b>${escapeHtml(o.name)}</b> ficou de café com leite</span><span class="chip">Temporada ${o.gameNum} · ${o.date}</span></div>`
  ).join('');
}

function renderSeasonsGrid(){
  const save = cur();
  const c = document.getElementById('seasonsGrid');
  if(!save.games.length){ c.innerHTML = '<div class="empty-state">Nenhuma temporada finalizada ainda.</div>'; return; }
  c.innerHTML = [...save.games].reverse().map(g=>`
    <div class="season-card" onclick="showSeasonDetail(${g.id})">
      <div class="season-top"><span class="season-num mono">TEMPORADA ${g.gameNum}</span><span class="season-date">${g.date}</span></div>
      <div class="season-winner">🏆 ${escapeHtml(g.winner)}</div>
      <div class="season-meta">
        ${g.cafe ? `<span class="chip danger">☕ ${escapeHtml(g.cafe)}</span>` : ''}
        <span class="chip">⚽ ${escapeHtml(g.reiPen||'—')}</span>
      </div>
    </div>`).join('');
  staggerChildren(c);
}

function showSeasonDetail(gid){
  const save = cur();
  const g = save.games.find(x=>x.id===gid); if(!g) return;
  const sorted = [...g.players].sort((a,b)=> g.scores[b] - g.scores[a]);
  const medals = ['🥇','🥈','🥉'];
  const c = document.getElementById('seasonDetailContent');
  c.innerHTML = `
    <div style="text-align:center;margin-bottom:16px;">
      <div class="eyebrow" style="justify-content:center;">TEMPORADA ${g.gameNum} · ${g.date}</div>
      <div class="display" style="font-size:24px;font-weight:800;color:var(--gold);">🏆 ${escapeHtml(g.winner)}</div>
    </div>
    ${g.cafe ? `<div class="king-banner" style="border-color:rgba(255,90,98,.35);background:rgba(255,90,98,.08);margin-bottom:14px;"><div>☕</div><div><div class="label">CAFÉ COM LEITE</div><div class="value" style="color:var(--danger)">${escapeHtml(g.cafe)}</div></div></div>` : ''}
    <table class="score" style="width:100%;margin-bottom:16px;">
      <thead><tr><th>Pos.</th><th>Técnico</th><th>Pontos</th></tr></thead>
      <tbody>${sorted.map((p,i)=>`<tr><td>${medals[i]||((i+1)+'º')}</td><td style="text-align:left">${escapeHtml(p)}</td><td class="mono">${g.scores[p]}</td></tr>`).join('')}</tbody>
    </table>
    <div class="grid-2">
      <div class="record-card"><div class="record-icon anim-spin">⚽</div><div><div class="record-label">REI DO PÊNALTI</div><div class="record-name">${escapeHtml(g.reiPen||'—')}</div><div class="record-val">${g.reiPenTotal||0}</div></div></div>
      <div class="record-card"><div class="record-icon anim-bounce">🎁</div><div><div class="record-label">REI DO DISTRITAL</div><div class="record-name">${escapeHtml(g.reiDist||'—')}</div><div class="record-val">${g.reiDistTotal||0}</div></div></div>
    </div>
  `;
  openModal('modalSeasonDetail');
}

// =================== [REMOVIDO] ANÁLISES (insights narrativos) ===================
/* DELETAR_INICIO
function computeAnalytics_REMOVE(){
  const save = cur();
  const games = save.games;
  const insights = [];
  if(!games.length) return insights;

  const everPlayers = Array.from(new Set(games.flatMap(g=>g.players)));

  let droughtLeader=null, droughtVal=-1, droughtNeverWon=false;
  everPlayers.forEach(p=>{
    let lastWinIdx=-1;
    games.forEach((g,i)=>{ if(g.winner===p) lastWinIdx=i; });
    const played = games.filter(g=>g.players.includes(p)).length;
    let val, neverWon=false;
    if(lastWinIdx===-1){ val = played; neverWon = true; } else { val = (games.length-1) - lastWinIdx; }
    if(val > droughtVal){ droughtVal = val; droughtLeader = p; droughtNeverWon = neverWon; }
  });
  if(false){
    insights.push({icon:'😮\u200d💨',
      title: droughtNeverWon ? `${droughtLeader} ainda não foi campeão` : `Jejum de ${droughtLeader}`,
      text: droughtNeverWon ? `Já são ${droughtVal} temporada(s) disputada(s) sem levantar o título.`
        : `Está há ${droughtVal} temporada(s) seguidas sem ser campeão — mesmo contando temporadas diferentes, o jejum continua.`});
  }

  // 2) Dobradinha
  const dobra = computeDobradinhas(save);
  const dobraSorted = Object.entries(dobra).sort((a,b)=>b[1]-a[1]);
  if(dobraSorted.length && dobraSorted[0][1] > 0){
    insights.push({icon:'🤝', title:`${dobraSorted[0][0]} é o Rei da Dobradinha`,
      text:`Já venceu a Taça e a 1ª Divisão na mesma temporada ${dobraSorted[0][1]} vez(es).`});
  }

  // 3) Sequência atual de títulos
  if(games.length>=2){
    let streakPlayer = games[games.length-1].winner;
    let streak=1;
    for(let i=games.length-2;i>=0;i--){ if(games[i].winner===streakPlayer) streak++; else break; }
    if(streak>=2){
      insights.push({icon:'🔥', title:`${streakPlayer} está embalado`,
        text: streak>=3 ? `Já são ${streak} temporadas seguidas no topo — o trono de Rei do Elifoot é dele!`
          : `Vem de ${streak} temporadas seguidas como campeão. Mais ${3-streak} para virar Rei do Elifoot.`});
    }
  }

  // 4) Desempenho médio por temporada
  const avg = {};
  everPlayers.forEach(p=>{
    const seasons = games.filter(g=>g.players.includes(p));
    const total = seasons.reduce((acc,g)=> acc + (g.scores[p]||0), 0);
    avg[p] = seasons.length ? Math.round(total/seasons.length) : 0;
  });
  const avgSorted = Object.entries(avg).sort((a,b)=> b[1]-a[1]);
  if(avgSorted.length >= 2){
    insights.push({icon:'📈', title:`${avgSorted[0][0]} é o mais consistente`, text:`Maior média de pontos por temporada: ${avgSorted[0][1]} pts.`});
    const last = avgSorted[avgSorted.length-1];
    if(last[1] !== avgSorted[0][1]){
      insights.push({icon:'📉', title:`${last[0]} precisa reagir`, text:`Menor média de pontos por temporada: ${last[1]} pts. Ainda dá tempo de virar o jogo.`});
    }
  }

  // 5) Rodadas dominadas
  const roundDom = {}; everPlayers.forEach(p=> roundDom[p]=0);
  games.forEach(g=> everPlayers.forEach(p=>{ roundDom[p] += (g.roundWins && g.roundWins[p]) || 0; }));
  const domSorted = Object.entries(roundDom).sort((a,b)=>b[1]-a[1]);
  if(domSorted.length && domSorted[0][1] > 0){
    insights.push({icon:'🎯', title:`${domSorted[0][0]} manda nas rodadas`, text:`Já venceu ${domSorted[0][1]} rodada(s) individuais, somando todas as temporadas jogadas.`});
  }

  // 6) Um insight automático por evento (positivo = elogio, negativo = zoeira)
  SCORE_ICONS.forEach((s,idx)=>{
    if(idx===5 || idx===6) return;
    const counts = {}; everPlayers.forEach(p=>counts[p]=0);
    games.forEach(g=> g.rounds.forEach(r=> everPlayers.forEach(p=>{ if(r[p] && r[p][idx]) counts[p]++; })));
    const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
    if(sorted.length && sorted[0][1] > 0){
      const [name,count] = sorted[0];
      const positive = s.val >= 0;
      insights.push({
        icon: s.icon,
        title: positive ? `${name} manda bem em "${s.label}"` : `${name} não escapa de "${s.label}"`,
        text: positive
          ? `Já conquistou "${s.label}" ${count} vez(es) — número a bater.`
          : `Já levou "${s.label}" ${count} vez(es) — é o recordista nessa categoria (de um jeito ou de outro).`
      });
    }
  });

  return insights;
}
function renderAnalytics(){
  const c = document.getElementById('analysisList');
  const insights = computeAnalytics();
  if(!insights.length){
    c.innerHTML = '<div class="empty-state">As análises aparecem conforme você for finalizando temporadas — o jogo é vivo, quanto mais dados, mais interessante fica.</div>';
  }else{
    c.innerHTML = insights.map(i=>`
      <div class="analysis-card">
        <div class="analysis-icon">${i.icon}</div>
        <div><div class="analysis-title">${escapeHtml(i.title)}</div><div class="analysis-text">${escapeHtml(i.text)}</div></div>
      </div>`).join('');
  }
  applyAnalysisVisibility();
}

// =================== OCULTAR/MOSTRAR ANÁLISES ===================
// Quando dá muita temporada jogada, a lista de análises fica gigante e não
// serve de muita coisa — deixa escondida se o usuário preferir (lembra a
// escolha entre visitas via localStorage).
const ANALYSIS_HIDDEN_KEY = 'elifoot98_analysis_hidden';
function isAnalysisHidden(){ return localStorage.getItem(ANALYSIS_HIDDEN_KEY) === '1'; }
function applyAnalysisVisibility(){
  const list = document.getElementById('analysisList');
  const btn = document.getElementById('toggleAnalysisBtn');
  if(!list || !btn) return;
  const hidden = isAnalysisHidden();
  list.style.display = hidden ? 'none' : 'flex';
  btn.textContent = hidden ? '👁 Mostrar análises' : '🙈 Ocultar análises';
}
function toggleAnalysisVisibility(){
  localStorage.setItem(ANALYSIS_HIDDEN_KEY, isAnalysisHidden() ? '0' : '1');
  applyAnalysisVisibility();
}
DELETAR_FIM */

// =================== COMPARATIVO ENTRE TODOS OS TÉCNICOS (dashboard) ===================
// O "maior campeão" é definido só por dois critérios: quem tem mais
// "Campeão da Primeira Divisão" vence; empatando, desempata por quem tem mais
// "Campeão da Taça". O resto não entra nessa conta.
// Estatísticas do comparativo somando TODAS as temporadas já arquivadas +
// a temporada em andamento — é pra comparar quem é o melhor técnico
// historicamente, não só quem está bem na temporada atual.
function computeAllTimeCompareStats(save, everPlayers){
  const stats = {};
  everPlayers.forEach(p=> stats[p] = { events: SCORE_ICONS.map(()=>0), roundWins:0 });

  save.games.forEach(g=>{
    g.rounds.forEach(r=> everPlayers.forEach(p=>{
      if(r[p]) SCORE_ICONS.forEach((s,i)=>{ stats[p].events[i] += Number(r[p][i])||0; });
    }));
    everPlayers.forEach(p=>{ stats[p].roundWins += (g.roundWins && g.roundWins[p]) || 0; });
  });

  save.currentGame.rounds.forEach((r,idx)=>{
    everPlayers.forEach(p=>{
      if(r[p]) SCORE_ICONS.forEach((s,i)=>{ stats[p].events[i] += Number(r[p][i])||0; });
    });
    const rWinner = computeRoundWinner(idx, save.players);
    if(rWinner && stats[rWinner]) stats[rWinner].roundWins++;
  });

  return stats;
}
// Soma os pontos de um técnico em todas as temporadas já arquivadas +
// (se ele ainda estiver ativo) a pontuação dele na temporada em andamento.
function allTimeTotalPoints(p, save){
  let total = save.games.reduce((acc,g)=> acc + (g.scores[p]||0), 0);
  if(save.players.includes(p)) total += playerTotal(p);
  return total;
}

function computeBiggestChampion(players, stats){
  if(!players.length) return null;
  const ranked = [...players].sort((a,b)=>{
    const byDiv1 = stats[b].events[0] - stats[a].events[0];
    if(byDiv1 !== 0) return byDiv1;
    return stats[b].events[1] - stats[a].events[1];
  });
  const top = ranked[0];
  if(!top || stats[top].events[0] <= 0) return null;
  // Se tiver mais de um técnico igualzinho nos dois critérios (mesma
  // Primeira Divisão e mesma Taça), não existe "maior campeão" único — não
  // dá pra escolher um arbitrariamente só porque veio primeiro na lista.
  const tiedWithTop = players.filter(p=>
    p !== top && stats[p].events[0] === stats[top].events[0] && stats[p].events[1] === stats[top].events[1]
  );
  if(tiedWithTop.length) return null;
  return top;
}

function renderCompareDashboard(){
  const save = cur();
  const t = document.getElementById('compareTable');
  const headline = document.getElementById('compareChampionHeadline');
  if(!t) return;

  const everPlayers = Array.from(new Set([...save.players, ...save.games.flatMap(g=>g.players)]));
  if(!everPlayers.length){
    t.innerHTML = '<tr><td class="empty-state">Cadastre os técnicos para comparar.</td></tr>';
    if(headline) headline.innerHTML = '';
    return;
  }

  const stats = computeAllTimeCompareStats(save, everPlayers);
  const champion = computeBiggestChampion(everPlayers, stats);

  if(headline){
    headline.innerHTML = champion
      ? `<span class="chip gold">🏆 Maior campeão (todas as temporadas): <b>${escapeHtml(champion)}</b> — ${stats[champion].events[0]}× Primeira Divisão</span>`
      : '';
  }

  let html = '<thead><tr><th>Métrica</th>';
  everPlayers.forEach(p=> html += `<th>${escapeHtml(p)}${p===champion ? ' 👑' : ''}</th>`);
  html += '</tr></thead><tbody>';

  html += '<tr class="total-row"><td>Pontos (todas as temporadas)</td>';
  everPlayers.forEach(p=>{
    const total = allTimeTotalPoints(p, save);
    html += `<td class="mono" style="color:${totalColor(total)}">${total}</td>`;
  });
  html += '</tr>';

  html += '<tr><td>Rodadas vencidas</td>';
  everPlayers.forEach(p=> html += `<td class="mono">${stats[p].roundWins}</td>`);
  html += '</tr>';

  SCORE_ICONS.forEach((s,i)=>{
    if(s.seasonBonus) return; // bônus de temporada é calculado ao vivo, não é "contado" por rodada
    html += `<tr><td><div class="event-label"><span>${s.icon}</span><span>${s.label}</span></div></td>`;
    everPlayers.forEach(p=>{
      const val = stats[p].events[i];
      const highlight = (i===0 && p===champion && val>0) ? ' compare-champion-cell' : '';
      html += `<td class="mono${highlight}">${val}</td>`;
    });
    html += '</tr>';
  });

  html += '</tbody>';
  t.innerHTML = html;
}

// =================== RELATÓRIOS POR TÉCNICO (dashboard) ===================
function computePlayerReport(p){
  const save = cur();
  const seasons = save.games.filter(g=>g.players.includes(p)).map(g=>({season:g.gameNum, score:g.scores[p]||0, winner:g.winner===p}));
  const eventCounts = SCORE_ICONS.map(()=>0);
  save.games.forEach(g=> g.rounds.forEach(r=>{ if(r[p]) SCORE_ICONS.forEach((s,i)=>{ eventCounts[i] += Number(r[p][i])||0; }); }));
  if(save.players.includes(p)){
    save.currentGame.rounds.forEach(r=>{ if(r[p]) SCORE_ICONS.forEach((s,i)=>{ eventCounts[i] += Number(r[p][i])||0; }); });
  }
  return {seasons, eventCounts};
}
function renderPlayerChips(){
  const save = cur();
  const everPlayers = Array.from(new Set([...save.players, ...save.games.flatMap(g=>g.players)]));
  const c = document.getElementById('reportPlayerChips');
  if(!everPlayers.length){ c.innerHTML = '<div class="empty-state">Cadastre técnicos e jogue ao menos uma temporada pra ver relatórios.</div>'; document.getElementById('reportBody').innerHTML=''; return; }
  if(!selectedReportPlayer || !everPlayers.includes(selectedReportPlayer)) selectedReportPlayer = everPlayers[0];
  c.innerHTML = everPlayers.map(p=>`<button class="chip ${p===selectedReportPlayer?'gold':''}" style="cursor:pointer;border:none;" onclick="selectReportPlayer('${escapeAttr(p)}')">${escapeHtml(p)}</button>`).join('');
  renderPlayerReportBody();
}
function selectReportPlayer(p){ selectedReportPlayer = p; renderPlayerChips(); }
// Pra cada temporada que o técnico "p" jogou, monta uma barra por técnico
// que jogou aquela mesma temporada (não só a dele) — é o "comparar com os
// outros" que aparece embaixo do gráfico individual. A barra dele fica em
// destaque (dourada/vermelha), as dos outros ficam apagadas.
function renderPlayerCompareSeasons(p){
  const save = cur();
  const seasons = save.games.filter(g=> g.players.includes(p));
  if(!seasons.length) return '<div class="empty-state">Ainda sem temporadas finalizadas para este técnico.</div>';

  return seasons.map(g=>{
    const maxAbs = Math.max(1, ...g.players.map(pl=> Math.abs(g.scores[pl]||0)));
    const rows = [...g.players].sort((a,b)=> (g.scores[b]||0) - (g.scores[a]||0)).map(pl=>{
      const score = g.scores[pl] || 0;
      const pct = Math.round((Math.abs(score)/maxAbs)*100);
      const isMe = pl === p;
      const color = isMe
        ? (score<0 ? 'var(--danger)' : 'var(--gold)')
        : (score<0 ? 'rgba(255,90,98,.35)' : 'rgba(154,163,178,.4)');
      const labelStyle = isMe ? 'color:var(--gold);font-weight:700;' : 'color:var(--muted);';
      return `<div class="report-bar-row" style="grid-template-columns:96px 1fr 56px;">
        <div class="report-bar-label" style="${labelStyle}">${escapeHtml(pl)}${isMe?' (você)':''}${g.winner===pl?' 🏆':''}</div>
        <div class="report-bar-track"><div class="report-bar-fill" style="width:${pct}%;background:${color};"></div></div>
        <div class="report-bar-val mono" style="${labelStyle}">${score}</div>
      </div>`;
    }).join('');
    return `<div style="margin-bottom:16px;">
      <div class="mono" style="font-size:11.5px;color:var(--muted);letter-spacing:0.08em;margin-bottom:8px;">TEMPORADA ${g.gameNum}${g.date?' · '+g.date:''}</div>
      <div class="report-chart">${rows}</div>
    </div>`;
  }).join('');
}

function renderPlayerReportBody(){
  const p = selectedReportPlayer;
  const body = document.getElementById('reportBody');
  if(!p){ body.innerHTML=''; return; }
  const {seasons, eventCounts} = computePlayerReport(p);
  const maxAbs = Math.max(1, ...seasons.map(s=>Math.abs(s.score)));
  const chartHtml = seasons.length ? seasons.map(s=>{
    const pct = Math.round((Math.abs(s.score)/maxAbs)*100);
    const color = s.score<0 ? 'var(--danger)' : 'var(--gold)';
    return `<div class="report-bar-row">
      <div class="report-bar-label">T${s.season}${s.winner?' 🏆':''}</div>
      <div class="report-bar-track"><div class="report-bar-fill" style="width:${pct}%;background:${color};"></div></div>
      <div class="report-bar-val mono" style="color:${color}">${s.score}</div>
    </div>`;
  }).join('') : '<div class="empty-state">Ainda sem temporadas finalizadas para este técnico.</div>';

  const eventsHtml = SCORE_ICONS.map((s,i)=>{
    if(s.seasonBonus) return ''; // bônus de temporada é calculado ao vivo, não é "contado" por rodada
    return `
    <div class="record-card">
      <div class="record-icon ${s.anim}">${s.icon}</div>
      <div><div class="record-label" style="font-size:10px;">${s.label.toUpperCase()}</div><div class="record-val" style="margin-top:4px;">${eventCounts[i]}×</div></div>
    </div>`;
  }).join('');

  const compareHtml = renderPlayerCompareSeasons(p);

  body.innerHTML = `
    <h4 class="display" style="font-size:15px;font-weight:700;margin:20px 0 12px;">📈 Pontuação por temporada</h4>
    <div class="report-chart">${chartHtml}</div>
    <h4 class="display" style="font-size:15px;font-weight:700;margin:24px 0 12px;">⚖️ Comparado com os outros técnicos (temporada a temporada)</h4>
    ${compareHtml}
    <h4 class="display" style="font-size:15px;font-weight:700;margin:24px 0 12px;">📋 Eventos acumulados</h4>
    <div class="grid-3">${eventsHtml}</div>
  `;
}

// =================== RESET ===================
function doResetSeason(){
  const save = cur();
  const newRound = {}; save.players.forEach(p=> newRound[p] = {});
  const newPen = {}; save.players.forEach(p=> newPen[p] = 0);
  const newDist = {}; save.players.forEach(p=> newDist[p] = 0);
  const newCleina = {}; save.players.forEach(p=> newCleina[p] = 1);
  const newChamado = {}; save.players.forEach(p=> newChamado[p] = 0);
  const newDemitido = {}; save.players.forEach(p=> newDemitido[p] = 0);
  save.currentGame = { rounds:[newRound], penalties:[newPen], distrital:[newDist], cleina:[newCleina], chamado:[newChamado], demitido:[newDemitido], currentRound:0 };
  saveState(); closeModal('modalResetSeason'); hideRoundBanner(); renderAll();
  toast('Temporada atual resetada.');
}
function doResetAll(){
  const save = cur();
  save.players = [];
  save.currentGame = { rounds:[{}], penalties:[{}], distrital:[{}], cleina:[{}], chamado:[{}], demitido:[{}], currentRound:0 };
  save.games = [];
  saveState(); closeModal('modalResetAll'); hideRoundBanner(); renderAll();
  toast('Histórico deste jogo apagado.');
}

// =================== BACKUP ===================
function exportBackup(){
  const blob = new Blob([JSON.stringify(state, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'elifoot98_backup.json'; a.click();
  URL.revokeObjectURL(url);
  toast('Backup baixado ✔');
}
function importBackup(ev){
  const file = ev.target.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = (e)=>{
    try{
      const loaded = JSON.parse(e.target.result);
      normalizeState(loaded);
      state = loaded; saveState(); renderAll();
      toast('Backup importado ✔');
    }catch(err){ toast('Arquivo inválido.'); }
    ev.target.value = '';
  };
  reader.readAsText(file);
}

// =================== HELPERS ===================
function escapeHtml(str){ return String(str).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function escapeAttr(str){ return String(str).replace(/'/g, "\\'"); }
function cssId(str){ return String(str).replace(/[^a-zA-Z0-9]/g,'_'); }

// Aplica o "reveal escalonado" (cada card surgindo um pouquinho depois do
// outro, tipo Apple) nos filhos diretos de um container. Só marca os
// elementos na PRIMEIRA vez que o container é preenchido nesta sessão —
// os re-renders seguintes (ex: a cada clique num placar) não repetem a
// animação, então não fica piscando toda hora.
function staggerChildren(idOrEl){
  const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
  if(!el || el.dataset.staggered === '1') { if(el) el.dataset.staggered = '1'; return; }
  Array.from(el.children).forEach((child, i)=>{
    child.classList.add('stagger-item');
    child.style.setProperty('--i', i);
  });
  el.dataset.staggered = '1';
}

// =================== RENDER ORCHESTRATION ===================
function renderGameSection(){
  renderActiveSaveLabel();
  renderPlayersList();
  renderRoundTabs();
  renderScoreTable();
  renderPenaltyList();
  renderDistritalList();
  renderCleinaList();
  renderChamadoList();
  renderDemitidoList();
}
function renderAll(){
  renderGameSection();
  renderLeaderboard();
  renderSeasonAwards();
  renderDobradinhaBanner();
  renderAllTime();
  renderHallOfFame();
  renderSkillTreePlayers();
  renderSkillTree(selectedSkillPlayer);
  renderPlayerChips();
  renderCompareDashboard();
}

// =================== NAVBAR / SCROLL UX ===================
(function setupNav(){
  const burger = document.getElementById('burgerBtn');
  const menu = document.getElementById('mobileMenu');
  burger.addEventListener('click', ()=>{ menu.style.display = menu.style.display === 'none' ? 'block' : 'none'; });
  document.querySelectorAll('.mnav').forEach(a=> a.addEventListener('click', ()=> menu.style.display='none'));

  const sections = document.querySelectorAll('section[id], header[id]');
  const links = document.querySelectorAll('.nav-links a');
  const obs = new IntersectionObserver((entries)=>{
    entries.forEach(entry=>{
      if(entry.isIntersecting){ links.forEach(l=> l.classList.toggle('active', l.getAttribute('href') === '#'+entry.target.id)); }
    });
  }, {rootMargin:'-45% 0px -50% 0px'});
  sections.forEach(s=> obs.observe(s));

  const revealObs = new IntersectionObserver((entries)=>{
    entries.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('in'); revealObs.unobserve(e.target); } });
  }, {threshold:0.12});
  document.querySelectorAll('.reveal').forEach(el=> revealObs.observe(el));
})();

// =================== PARALLAX / FOTOS DESLIZANDO NO SCROLL ===================
// Efeito "scroll-scrub" sutil: a foto do hero se move mais devagar que o
// scroll (parallax clássico), e a arte do Rei do Elifoot desliza a posição
// de fundo aos poucos conforme o card passa pela tela — dá aquela sensação
// de imagem viva em vez de estática, sem exagerar.
(function setupParallax(){
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced) return;
  const heroArt = document.querySelector('.hero-art');
  const bgTargets = Array.from(document.querySelectorAll('[data-parallax="bg"]'));
  if(!heroArt && !bgTargets.length) return;

  let ticking = false;
  function update(){
    const scrollY = window.scrollY || window.pageYOffset;
    if(heroArt){
      const shift = Math.min(scrollY * 0.15, 70);
      heroArt.style.transform = `translateY(${shift}px)`;
    }
    const vh = window.innerHeight || document.documentElement.clientHeight;
    bgTargets.forEach(el=>{
      const rect = el.getBoundingClientRect();
      const progress = Math.min(Math.max(1 - (rect.top / vh), 0), 1.3);
      el.style.backgroundPositionY = (38 + progress * 16) + '%';
    });
    ticking = false;
  }
  function onScroll(){
    if(!ticking){ requestAnimationFrame(update); ticking = true; }
  }
  window.addEventListener('scroll', onScroll, {passive:true});
  window.addEventListener('resize', onScroll);
  update();
})();

// =================== INIT ===================
initState();
