/**
 * Backend do Google Apps Script para a página "Processos Atribuídos".
 * Publique este script como aplicativo da Web (Deploy > New deployment > Web app),
 * com "Execute as: Me" e "Who has access: Anyone", e cole a URL gerada
 * na página (botão "Configurar planilha").
 */

var SHEET_NAME = 'Processos';
var DOCS_FOLDER_NAME = 'Processos Atribuídos - Documentos';
var HEADERS = [
  'ID', 'Natureza', 'NumeroProcesso', 'Status', 'Distribuicao',
  'Assunto', 'DocLink', 'OrgaoJulgador', 'CriadoEm', 'AtualizadoEm'
];
var EDITABLE_FIELDS = [
  'Natureza', 'NumeroProcesso', 'Status', 'Distribuicao', 'Assunto', 'OrgaoJulgador'
];

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  } else {
    ensureHeaders_(sheet);
  }
  return sheet;
}

// Planilhas criadas por versões anteriores do script não têm todas as colunas
// atuais; as que faltam são acrescentadas ao final do cabeçalho.
function ensureHeaders_(sheet) {
  var existing = getHeaders_(sheet);
  HEADERS.forEach(function (h) {
    if (existing.indexOf(h) === -1) {
      existing.push(h);
      sheet.getRange(1, existing.length).setValue(h);
    }
  });
}

function getHeaders_(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
}

function doGet(e) {
  try {
    var sheet = getSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return jsonResponse_({ ok: true, data: [] });
    }
    var values = sheet.getRange(1, 1, lastRow, sheet.getLastColumn()).getValues();
    var headers = values[0];
    var rows = values.slice(1).map(function (row) {
      var obj = {};
      headers.forEach(function (h, i) {
        var v = row[i];
        if (v instanceof Date) {
          v = Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        obj[h] = v;
      });
      return obj;
    }).filter(function (obj) { return obj.ID; });
    return jsonResponse_({ ok: true, data: rows });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var action = body.action;
    var sheet = getSheet_();
    var headers = getHeaders_(sheet);

    if (action === 'create') {
      var id = Utilities.getUuid();
      var now = new Date().toISOString();
      var record = body.record || {};
      var docUrl = createDocForRecord_(record);
      var values = { ID: id, DocLink: docUrl, CriadoEm: now, AtualizadoEm: now };
      EDITABLE_FIELDS.forEach(function (f) { values[f] = record[f] || ''; });
      sheet.appendRow(headers.map(function (h) {
        return values[h] === undefined ? '' : values[h];
      }));
      return jsonResponse_({ ok: true, id: id, docLink: docUrl });
    }

    if (action === 'update') {
      var updRecord = body.record || {};
      var rowIndex = findRowById_(sheet, body.id);
      if (rowIndex === -1) return jsonResponse_({ ok: false, error: 'Registro não encontrado' });
      EDITABLE_FIELDS.forEach(function (f) {
        sheet.getRange(rowIndex, headers.indexOf(f) + 1).setValue(updRecord[f] || '');
      });
      sheet.getRange(rowIndex, headers.indexOf('AtualizadoEm') + 1)
        .setValue(new Date().toISOString());
      return jsonResponse_({ ok: true });
    }

    if (action === 'delete') {
      var delRowIndex = findRowById_(sheet, body.id);
      if (delRowIndex === -1) return jsonResponse_({ ok: false, error: 'Registro não encontrado' });
      sheet.deleteRow(delRowIndex);
      return jsonResponse_({ ok: true });
    }

    return jsonResponse_({ ok: false, error: 'Ação inválida: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function createDocForRecord_(record) {
  try {
    var titleParts = [];
    if (record.NumeroProcesso) titleParts.push(record.NumeroProcesso);
    if (record.Natureza) titleParts.push(record.Natureza);
    var title = titleParts.length ? titleParts.join(' - ') : 'Processo sem número';

    var doc = DocumentApp.create(title);
    var body = doc.getBody();
    body.appendParagraph(title).setHeading(DocumentApp.ParagraphHeading.TITLE);
    body.appendParagraph('Natureza: ' + (record.Natureza || '-'));
    body.appendParagraph('Nº Processo: ' + (record.NumeroProcesso || '-'));
    body.appendParagraph('Status: ' + (record.Status || '-'));
    body.appendParagraph('Distribuição: ' + (record.Distribuicao || '-'));
    body.appendParagraph('Assunto: ' + (record.Assunto || '-'));
    body.appendParagraph('');
    body.appendHorizontalRule();
    doc.saveAndClose();

    var file = DriveApp.getFileById(doc.getId());
    var folder = getOrCreateDocsFolder_();
    folder.addFile(file);
    DriveApp.getRootFolder().removeFile(file);

    return doc.getUrl();
  } catch (err) {
    return '';
  }
}

function getOrCreateDocsFolder_() {
  var folders = DriveApp.getFoldersByName(DOCS_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DOCS_FOLDER_NAME);
}

function findRowById_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) return i + 2;
  }
  return -1;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Uso único: renomeia na planilha o status antigo "Aguardando redistribuição"
 * para "Redistribuído". Abra o editor do Apps Script, escolha esta função
 * no menu e clique em "Executar". A página já mostra o nome novo mesmo antes disso.
 */
function renomearStatusRedistribuido() {
  var sheet = getSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var col = getHeaders_(sheet).indexOf('Status') + 1;
  var range = sheet.getRange(2, col, lastRow - 1, 1);
  var changed = 0;
  var values = range.getValues().map(function (row) {
    if (row[0] === 'Aguardando redistribuição') { changed++; return ['Redistribuído']; }
    return row;
  });
  range.setValues(values);
  return changed;
}
