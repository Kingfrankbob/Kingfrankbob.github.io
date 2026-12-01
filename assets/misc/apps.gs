/**
 * @OnlyCurrentDoc
 */

function authorizeExternalFetch() {
  UrlFetchApp.fetch("https://canvas.ou.edu");
}

// Handle GET requests (prevents standard GET CORS/redirect blocks during testing)
function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var data = {
    status: "success",
    tasks: readSheetData(ss, "Tasks"),
    workouts: readSheetData(ss, "Workouts"),
    schedule: readSheetData(ss, "Schedule")
  };
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

var SHEET_SCHEMAS = {
  Tasks: ["id", "title", "category", "priority", "dueDate", "dueTime", "completed", "deleted", "updatedAt"],
  Workouts: ["id", "name", "weight", "sets", "reps", "date", "deleted", "updatedAt"],
  Schedule: ["id", "title", "date", "time", "completed", "nagInterval", "repeat", "repeatDays", "repeatUntil", "deleted", "updatedAt"]
};

function normalizeHeader(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function headerAliases(sheetName, header) {
  var aliases = {
    dueDate: ["date", "datedue"],
    dueTime: ["time", "timedue"],
    updatedAt: ["updated", "lastupdated", "modifiedat"],
    nagInterval: ["nag", "nagintervalminutes"]
  };
  return [header].concat(aliases[header] || []).map(normalizeHeader);
}

function columnForHeader(headers, sheetName, field) {
  var aliases = headerAliases(sheetName, field);
  for (var i = 0; i < headers.length; i++) {
    if (aliases.indexOf(normalizeHeader(headers[i])) !== -1) return i;
  }
  return -1;
}

function sheetDateValue(value, timeZone) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, timeZone, "yyyy-MM-dd");
  }
  if (typeof value === "number" && isFinite(value)) {
    var date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return isNaN(date.getTime())
      ? String(value)
      : Utilities.formatDate(date, "UTC", "yyyy-MM-dd");
  }
  return value == null ? "" : String(value).trim();
}

function sheetTimeValue(value, timeZone) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, timeZone, "HH:mm");
  }
  if (typeof value === "number" && isFinite(value) && value >= 0 && value < 1) {
    var minutes = Math.round(value * 24 * 60) % (24 * 60);
    return (
      ("0" + Math.floor(minutes / 60)).slice(-2) +
      ":" +
      ("0" + minutes % 60).slice(-2)
    );
  }
  var text = value == null ? "" : String(value).trim();
  var timeMatch = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (timeMatch) {
    return ("0" + timeMatch[1]).slice(-2) + ":" + timeMatch[2];
  }
  var timestamp = new Date(text);
  if (text && !isNaN(timestamp.getTime())) {
    return Utilities.formatDate(timestamp, timeZone, "HH:mm");
  }
  return text;
}

function readSheetData(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];

  var rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];
  var headers = rows[0];
  var timeZone = ss.getSpreadsheetTimeZone();
  var items = [];
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    var idColumn = columnForHeader(headers, sheetName, "id");
    var id = idColumn >= 0 ? row[idColumn] : row[0];
    if (!id) continue;

    function value(field, fallbackIndex) {
      var column = columnForHeader(headers, sheetName, field);
      return row[column >= 0 ? column : fallbackIndex];
    }

    function date(field, fallbackIndex) {
      return sheetDateValue(value(field, fallbackIndex), timeZone);
    }

    function time(field, fallbackIndex) {
      return sheetTimeValue(value(field, fallbackIndex), timeZone);
    }

    function updatedAt(fallbackIndex) {
      var result = value("updatedAt", fallbackIndex);
      return result instanceof Date ? result.getTime() : result;
    }

    if (sheetName === "Tasks") {
      items.push({
        id: String(id),
        title: value("title", 1),
        category: value("category", 2),
        priority: value("priority", 3),
        dueDate: date("dueDate", 4),
        dueTime: time("dueTime", -1),
        completed: value("completed", 6),
        deleted: value("deleted", 7),
        updatedAt: updatedAt(8)
      });
    } else if (sheetName === "Workouts") {
      items.push({
        id: String(id),
        name: value("name", 1),
        weight: value("weight", 2),
        sets: value("sets", 3),
        reps: value("reps", 4),
        date: date("date", 5),
        deleted: value("deleted", 6),
        updatedAt: updatedAt(7)
      });
    } else if (sheetName === "Schedule") {
      items.push({
        id: String(id),
        title: value("title", 1),
        date: date("date", 2),
        time: time("time", 3),
        completed: value("completed", 4),
        nagInterval: value("nagInterval", 5),
        repeat: value("repeat", 6),
        repeatDays: value("repeatDays", -1),
        repeatUntil: date("repeatUntil", -1),
        deleted: value("deleted", 7),
        updatedAt: updatedAt(8)
      });
    }
  }
  return items;
}

function migrateSheetHeaders(ss, sheetName, sheet) {
  var headers = SHEET_SCHEMAS[sheetName];
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow(headers);
    return sheet;
  }

  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  if (!lastRow || !lastColumn) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    return sheet;
  }

  var oldRows = sheet.getRange(1, 1, lastRow, lastColumn).getValues();
  var oldHeaders = oldRows[0];
  var recognized = columnForHeader(oldHeaders, sheetName, "id") >= 0;
  headers.forEach(function(field) {
    if (columnForHeader(oldHeaders, sheetName, field) >= 0) recognized = true;
  });
  if (!recognized) {
    throw new Error("Could not recognize the header row in the " + sheetName + " sheet.");
  }

  var extraHeaders = oldHeaders.filter(function(header) {
    return headers.every(function(field) {
      return headerAliases(sheetName, field).indexOf(normalizeHeader(header)) === -1;
    });
  });
  var migratedHeaders = headers.concat(extraHeaders);
  var migratedRows = [migratedHeaders];
  for (var r = 1; r < oldRows.length; r++) {
    var oldRow = oldRows[r];
    var newRow = headers.map(function(field) {
      var column = columnForHeader(oldHeaders, sheetName, field);
      return column >= 0 ? oldRow[column] : "";
    });
    extraHeaders.forEach(function(extraHeader) {
      var column = oldHeaders.indexOf(extraHeader);
      newRow.push(column >= 0 ? oldRow[column] : "");
    });
    migratedRows.push(newRow);
  }
  sheet.getRange(1, 1, migratedRows.length, migratedHeaders.length).setValues(migratedRows);
  return sheet;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("No post body received.");
    }

    var data = JSON.parse(e.postData.contents);
    
    // Canvas Import Proxy Handler
    if (data.action === "fetch_canvas") {
      var domain = data.domain.replace(/^https?:\/\//, '').replace(/\/$/, '');
      var token = data.token;
      var startDate = data.startDate;
      var endDate = data.endDate;
      
      var url = "https://" + domain + "/api/v1/users/self/planner/items?start_date=" + startDate + "&end_date=" + endDate;
      var options = {
        "method": "get",
        "headers": { "Authorization": "Bearer " + token },
        "muteHttpExceptions": true
      };
      
      var res = UrlFetchApp.fetch(url, options);
      var responseCode = res.getResponseCode();
      var responseText = res.getContentText();
      
      if (responseCode !== 200) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          message: "Canvas HTTP " + responseCode + ": " + responseText
        })).setMimeType(ContentService.MimeType.JSON);
      }
      
      return ContentService.createTextOutput(responseText)
        .setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // Incremental Upsert Helper
    function upsertSheetData(sheetName, headers, items, keyColIndex, mapRow) {
      var sheet = migrateSheetHeaders(ss, sheetName, ss.getSheetByName(sheetName));
      
      var data = sheet.getDataRange().getValues();
      var existingMap = {}; // id -> rowIndex (1-based)
      for (var i = 1; i < data.length; i++) {
        var rowId = String(data[i][keyColIndex]);
        if (rowId) existingMap[rowId] = i + 1;
      }
      
      items.forEach(function(item) {
        var newRow = mapRow(item);
        var rowNum = existingMap[item.id];
        if (rowNum) {
          // Update row in place
          sheet.getRange(rowNum, 1, 1, newRow.length).setValues([newRow]);
        } else {
          // Append new row
          sheet.appendRow(newRow);
        }
      });
    }

    // Sync Tasks (Incremental)
    if (data.tasks) {
      upsertSheetData("Tasks", 
        SHEET_SCHEMAS.Tasks,
        data.tasks, 0,
        function(t) { return [t.id, t.title, t.category, t.priority, String(t.dueDate), String(t.dueTime || ""), t.completed, t.deleted === true, t.updatedAt]; }
      );
    }

    // Sync Workouts (Incremental)
    if (data.workouts) {
      upsertSheetData("Workouts",
        SHEET_SCHEMAS.Workouts,
        data.workouts, 0,
        function(w) { return [w.id, w.name, w.weight, w.sets, w.reps, String(w.date), w.deleted === true, w.updatedAt]; }
      );
    }

    // Sync Schedule (Incremental)
    if (data.schedule) {
      upsertSheetData("Schedule",
        SHEET_SCHEMAS.Schedule,
        data.schedule, 0,
        function(s) { return [s.id, s.title, String(s.date), String(s.time), s.completed, s.nagInterval, s.repeat, (s.repeatDays || []).join(","), String(s.repeatUntil || ""), s.deleted === true, s.updatedAt]; }
      );
    }

    return ContentService.createTextOutput(JSON.stringify({status: "success"}))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({status: "error", message: err.toString()}))
      .setMimeType(ContentService.MimeType.JSON);
  }
}