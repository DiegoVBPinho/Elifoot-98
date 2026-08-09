/**
 * ELIFOOT 98 PREMIUM — Backend em Google Apps Script
 * -----------------------------------------------------------------
 * Este script transforma a sua planilha Google Sheets num "banco de
 * dados" simples: o site (HTML/JS no Netlify) chama este script para
 * LER (doGet) e SALVAR (doPost) o estado completo do jogo.
 *
 * COMO INSTALAR:
 * 1. Abra a sua planilha (a que você já compartilhou).
 * 2. Menu Extensões → Apps Script.
 * 3. Apague o conteúdo do arquivo "Código.gs" e cole TODO este arquivo.
 * 4. Clique em "Implantar" → "Nova implantação".
 * 5. Tipo: "App da Web".
 *    - Executar como: Eu (seu e-mail)
 *    - Quem pode acessar: Qualquer pessoa
 * 6. Clique em "Implantar", autorize as permissões pedidas.
 * 7. Copie a URL que termina em /exec — essa é a APPS_SCRIPT_URL.
 * 8. Cole essa URL dentro do arquivo js/config.js do site.
 *
 * Sempre que você editar este script, você precisa criar uma NOVA
 * implantação (ou "gerenciar implantações" → editar → nova versão)
 * para as mudanças valerem.
 */

const SHEET_ESTADO = 'Estado';
const SHEET_HISTORICO = 'Historico';

function getEstadoSheet_(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_ESTADO);
  if(!sheet){
    sheet = ss.insertSheet(SHEET_ESTADO);
    sheet.getRange('A1').setValue('{}');
    sheet.getRange('A1').setNote('Não edite esta célula manualmente — ela guarda todo o estado do jogo em formato JSON.');
  }
  return sheet;
}

function getHistoricoSheet_(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_HISTORICO);
  if(!sheet){
    sheet = ss.insertSheet(SHEET_HISTORICO);
    sheet.appendRow(['Temporada','Campeão','Data','Café com leite','Rei do Pênalti','Rei Distrital','Mais Demitido','Mais Chamado pra Time']);
    sheet.getRange('A1:H1').setFontWeight('bold');
  }
  return sheet;
}

function doGet(e){
  const sheet = getEstadoSheet_();
  const json = sheet.getRange('A1').getValue() || '{}';
  let state;
  try{ state = JSON.parse(json); }catch(err){ state = {}; }
  return ContentService
    .createTextOutput(JSON.stringify({ ok:true, state:state }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e){
  try{
    const body = JSON.parse(e.postData.contents);

    if(body.action === 'save' && body.state){
      const sheet = getEstadoSheet_();
      sheet.getRange('A1').setValue(JSON.stringify(body.state));
      sheet.getRange('B1').setValue(new Date());
      sheet.getRange('B1').setNote('Última atualização recebida do site.');

      // Reescreve a aba "Historico" em texto legível, útil se você
      // quiser abrir a planilha e ver as temporadas sem precisar do site.
      if(Array.isArray(body.state.games)){
        const log = getHistoricoSheet_();
        const lastRow = log.getLastRow();
        if(lastRow > 1) log.getRange(2,1,lastRow-1,8).clearContent();
        body.state.games.forEach((g, i)=>{
          log.getRange(i+2, 1, 1, 8).setValues([[
            g.gameNum, g.winner, g.date, g.cafe || '',
            (g.reiPen||'—') + ' (' + (g.reiPenTotal||0) + ')',
            (g.reiDist||'—') + ' (' + (g.reiDistTotal||0) + ')',
            (g.maisDemitido||'—') + ' (' + (g.maisDemitidoTotal||0) + ')',
            (g.maisChamado||'—') + ' (' + (g.maisChamadoTotal||0) + ')'
          ]]);
        });
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok:true }))
      .setMimeType(ContentService.MimeType.JSON);

  }catch(err){
    return ContentService
      .createTextOutput(JSON.stringify({ ok:false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
