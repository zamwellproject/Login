/**
 * ZAMWELL LOGIN — Google Apps Script authentication API
 *
 * Spreadsheet columns: username | salt | password_hash | active
 * Store only salted SHA-256 hashes, never plaintext passwords.
 */
const CONFIG = {
  SPREADSHEET_ID: "1-wZT9v7C7HgN6Eqq5m8k0zi0sQ37oT0GAZ8H74k5dwU",
  SHEET_NAME: "Users",
  MAX_ATTEMPTS: 5,
  LOCK_MINUTES: 10,
  SESSION_SECONDS: 21600
};

function doGet() {
  return json_({ success: true, service: "Zamwell Auth API", status: "online" });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.action !== "login") return json_({ success: false, message: "Permintaan tidak valid." });
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!username || !password || username.length > 80 || password.length > 256) {
      return json_({ success: false, message: "Username atau password tidak sesuai." });
    }

    const cache = CacheService.getScriptCache();
    const rateKey = "login:" + digest_(username);
    const attempts = Number(cache.get(rateKey) || 0);
    if (attempts >= CONFIG.MAX_ATTEMPTS) {
      return json_({ success: false, message: "Terlalu banyak percobaan. Silakan tunggu 10 menit." });
    }

    const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
    if (!sheet || sheet.getLastRow() < 2) throw new Error("Auth database is not configured.");
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues();
    let account = null;
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim().toLowerCase() === username) {
        account = rows[i];
        break;
      }
    }

    // Use a dummy hash path for unknown users; response remains generic.
    const salt = account ? String(account[1]) : "zamwell-dummy-salt";
    const expected = account ? String(account[2]) : digest_("not-a-real-password");
    const actual = digest_(salt + password);
    const active = account && String(account[3]).trim().toLowerCase() !== "false" &&
      String(account[3]).trim().toLowerCase() !== "0" &&
      String(account[3]).trim().toLowerCase() !== "nonaktif";
    if (!account || !active || !constantTimeEqual_(actual, expected)) {
      cache.put(rateKey, String(attempts + 1), CONFIG.LOCK_MINUTES * 60);
      return json_({ success: false, message: "Username atau password tidak sesuai." });
    }

    cache.remove(rateKey);
    const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
    cache.put("session:" + digest_(token), JSON.stringify({ username: username, created: Date.now() }), CONFIG.SESSION_SECONDS);
    return json_({ success: true, message: "Login berhasil.", token: token, expiresIn: CONFIG.SESSION_SECONDS });
  } catch (err) {
    console.error("Authentication error: " + err.message);
    return json_({ success: false, message: "Layanan login sedang bermasalah. Silakan coba kembali." });
  }
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function digest_(value) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
  return bytes.map(function(b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? "0" + v : v;
  }).join("");
}

function constantTimeEqual_(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Run once after setting SPREADSHEET_ID. */
function setupSheet() {
  if (CONFIG.SPREADSHEET_ID.indexOf("PASTE_") === 0) throw new Error("Set SPREADSHEET_ID in CONFIG first.");
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["username", "salt", "password_hash", "active"]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 4).setFontWeight("bold");
    sheet.setColumnWidths(1, 4, 180);
  }
}

/**
 * Run from the bound spreadsheet's Apps Script editor to create an account.
 * Password is prompted privately and only its salted hash is stored.
 */
function addUserFromPrompt() {
  const ui = SpreadsheetApp.getUi();
  const nameResult = ui.prompt("Tambah akun Zamwell", "Masukkan username baru:", ui.ButtonSet.OK_CANCEL);
  if (nameResult.getSelectedButton() !== ui.Button.OK) return;
  const username = nameResult.getResponseText().trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,80}$/.test(username)) throw new Error("Username: gunakan 3-80 karakter a-z, 0-9, titik, garis bawah, atau minus.");
  const passResult = ui.prompt("Password akun", "Masukkan password (minimal 10 karakter):", ui.ButtonSet.OK_CANCEL);
  if (passResult.getSelectedButton() !== ui.Button.OK) return;
  const password = passResult.getResponseText();
  if (password.length < 10 || password.length > 256) throw new Error("Password harus 10-256 karakter.");
  const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw new Error("Jalankan setupSheet() terlebih dahulu.");
  const users = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues().flat() : [];
  if (users.some(function(u) { return String(u).trim().toLowerCase() === username; })) throw new Error("Username sudah digunakan.");
  const salt = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
  sheet.appendRow([username, salt, digest_(salt + password), true]);
  ui.alert("Akun berhasil dibuat. Password tidak disimpan dalam bentuk teks.");
}

/**
 * iPad-friendly account creation:
 * 1) Run prepareUserEntry() once.
 * 2) Enter username in NewUser!A2 and password in NewUser!B2.
 * 3) Run addUserFromSheet(). The input cells are cleared after processing.
 */
function prepareUserEntry() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sheet = ss.getSheetByName("NewUser");
  if (!sheet) sheet = ss.insertSheet("NewUser");
  sheet.getRange("A1:B1").setValues([["username", "password (sementara)"]]);
  sheet.getRange("A1:B1").setFontWeight("bold");
  sheet.setFrozenRows(1);
  sheet.setColumnWidths(1, 2, 220);
  sheet.getRange("A2:B2").clearContent();
}

function addUserFromSheet() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const input = ss.getSheetByName("NewUser");
  const usersSheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!input || !usersSheet) throw new Error("Jalankan setupSheet() dan prepareUserEntry() terlebih dahulu.");

  const values = input.getRange("A2:B2").getDisplayValues()[0];
  const username = String(values[0] || "").trim().toLowerCase();
  const password = String(values[1] || "");
  if (!/^[a-z0-9._-]{3,80}$/.test(username)) {
    input.getRange("B2").clearContent();
    throw new Error("Username harus 3-80 karakter: a-z, 0-9, titik, garis bawah, atau minus.");
  }
  if (password.length < 10 || password.length > 256) {
    input.getRange("B2").clearContent();
    throw new Error("Password harus 10-256 karakter. Isi ulang pada NewUser!B2.");
  }

  try {
    const users = usersSheet.getLastRow() > 1
      ? usersSheet.getRange(2, 1, usersSheet.getLastRow() - 1, 1).getDisplayValues().flat()
      : [];
    if (users.some(function(u) { return String(u).trim().toLowerCase() === username; })) {
      throw new Error("Username sudah digunakan.");
    }
    const salt = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
    usersSheet.appendRow([username, salt, digest_(salt + password), true]);
  } finally {
    input.getRange("A2:B2").clearContent();
  }
}

/** Optional admin helper: mark the username in the selected row as inactive. */
function deactivateSelectedUser() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet || sheet.getActiveRange().getRow() < 2) throw new Error("Pilih baris akun (bukan header) terlebih dahulu.");
  sheet.getRange(sheet.getActiveRange().getRow(), 4).setValue(false);
}
