/**
 * Google Apps Script Web App for Maths Day Event — Student Registration & Score Tracking
 *
 * Columns (Row 1 headers, auto-created if empty):
 *   A: Timestamp
 *   B: Student Name
 *   C: Roll Number
 *   D: Year
 *   E: Department
 *   F: Class Section
 *   G: Quiz Attendance
 *   H: Access Code
 *   I: Score
 *   J: Correct Count
 *   K: Total Time (ms)
 *   L: Submitted At
 *   M: Attempt 2 Score
 *   N: Attempt 2 Correct
 *   O: Attempt 2 Time (ms)
 *   P: Attempt 2 Submitted At
 *   Q: Re-attempt Feedback
 */

var SHEET_NAME = "Registrations";
var HEADERS = [
  "Timestamp",
  "Student Name",
  "Roll Number",
  "Year",
  "Department",
  "Class Section",
  "Quiz Attendance",
  "Access Code",
  "Score",
  "Correct Count",
  "Total Time (ms)",
  "Submitted At",
  "Attempt 2 Score",
  "Attempt 2 Correct",
  "Attempt 2 Time (ms)",
  "Attempt 2 Submitted At",
  "Re-attempt Feedback",
];

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  } else if (sheet.getLastColumn() < HEADERS.length) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold");
  }
  return sheet;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var expectedSecret =
      PropertiesService.getScriptProperties().getProperty("SHEETS_SECRET") || "";
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonResponse_({ ok: false, error: "unauthorized" });
    }

    var sheet = getOrCreateSheet_();
    var action = payload.action;

    if (action === "register") {
      var roll = String(payload.rollNumber || "").trim().toUpperCase();
      if (!roll) {
        return jsonResponse_({ ok: false, error: "missing_roll_number" });
      }

      // Prevent duplicate rows for the same roll number
      var lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        var existingRolls = sheet.getRange(2, 3, lastRow - 1, 1).getValues();
        for (var i = 0; i < existingRolls.length; i++) {
          if (String(existingRolls[i][0]).trim().toUpperCase() === roll) {
            return jsonResponse_({ ok: false, error: "duplicate_roll_number" });
          }
        }
      }

      sheet.appendRow([
        payload.registeredAt || new Date().toISOString(),
        payload.name || "",
        roll,
        payload.year || "",
        payload.department || "",
        payload.section || "",
        payload.attending || "",
        payload.accessCode || "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
      ]);
      return jsonResponse_({ ok: true, action: "register" });
    }

    if (action === "score") {
      var targetRoll = String(payload.rollNumber || "").trim().toUpperCase();
      var targetCode = String(payload.accessCode || "").trim().toUpperCase();
      var totalRows = sheet.getLastRow();

      if (totalRows > 1) {
        var rows = sheet.getRange(2, 1, totalRows - 1, HEADERS.length).getValues();
        for (var r = 0; r < rows.length; r++) {
          var rowRoll = String(rows[r][2]).trim().toUpperCase();
          var rowCode = String(rows[r][7]).trim().toUpperCase();
          if (rowRoll === targetRoll && (!targetCode || rowCode === targetCode)) {
            var sheetRow = r + 2;
            var attemptNum = Number(payload.attemptNumber || 1);
            if (attemptNum >= 2) {
              sheet.getRange(sheetRow, 13, 1, 5).setValues([
                [
                  payload.score,
                  payload.correct,
                  payload.totalMs,
                  payload.submittedAt || new Date().toISOString(),
                  payload.reattemptFeedback || "",
                ],
              ]);
            } else {
              sheet.getRange(sheetRow, 9, 1, 4).setValues([
                [
                  payload.score,
                  payload.correct,
                  payload.totalMs,
                  payload.submittedAt || new Date().toISOString(),
                ],
              ]);
            }
            return jsonResponse_({ ok: true, action: "score", attemptNumber: attemptNum, row: sheetRow });
          }
        }
      }

      return jsonResponse_({ ok: false, error: "student_row_not_found" });
    }

    if (action === "round2_score") {
      var r2Sheet = ss.getSheetByName("Round 2") || ss.insertSheet("Round 2");
      if (r2Sheet.getLastRow() === 0) {
        r2Sheet.appendRow([
          "Timestamp",
          "Roll Number",
          "Student Name",
          "Access Code",
          "Round 2 Score",
          "Round 2 Correct",
          "Total Time (ms)",
          "Submitted At",
        ]);
        r2Sheet.getRange(1, 1, 1, 8).setFontWeight("bold");
        r2Sheet.setFrozenRows(1);
      }
      r2Sheet.appendRow([
        new Date(),
        String(payload.rollNumber || "").trim().toUpperCase(),
        String(payload.name || "").trim(),
        String(payload.accessCode || "").trim().toUpperCase(),
        payload.score,
        payload.correct,
        payload.totalMs,
        payload.submittedAt || new Date().toISOString(),
      ]);
      return jsonResponse_({ ok: true, action: "round2_score" });
    }

    return jsonResponse_({ ok: false, error: "unknown_action" });
  } finally {
    lock.releaseLock();
  }
}
