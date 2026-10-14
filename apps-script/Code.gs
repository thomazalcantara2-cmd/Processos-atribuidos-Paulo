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
  'Assunto', 'DocLink', 'CriadoEm', 'AtualizadoEm'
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
  }
  return sheet;
}

function doGet(e) {
  try {
    var sheet = getSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return jsonResponse_({ ok: true, data: [] });
    }
    var values = sheet.getRange(1, 1, lastRow, HEADERS.length).getValues();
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

    if (action === 'create') {
      var id = Utilities.getUuid();
      var now = new Date().toISOString();
      var record = body.record || {};
      var docUrl = createDocForRecord_(record);
      sheet.appendRow([
        id,
        record.Natureza || '',
        record.NumeroProcesso || '',
        record.Status || '',
        record.Distribuicao || '',
        record.Assunto || '',
        docUrl,
        now,
        now
      ]);
      return jsonResponse_({ ok: true, id: id, docLink: docUrl });
    }

    if (action === 'update') {
      var updId = body.id;
      var updRecord = body.record || {};
      var rowIndex = findRowById_(sheet, updId);
      if (rowIndex === -1) return jsonResponse_({ ok: false, error: 'Registro não encontrado' });
      sheet.getRange(rowIndex, 2, 1, 5).setValues([[
        updRecord.Natureza || '',
        updRecord.NumeroProcesso || '',
        updRecord.Status || '',
        updRecord.Distribuicao || '',
        updRecord.Assunto || ''
      ]]);
      sheet.getRange(rowIndex, 9).setValue(new Date().toISOString());
      return jsonResponse_({ ok: true });
    }

    if (action === 'delete') {
      var delId = body.id;
      var delRowIndex = findRowById_(sheet, delId);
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
