const profileRepo = require("../repositories/profileRepository");

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// PostgreSQL NUMERIC values are returned as strings by pg. Normalize them
// for the existing React Native player dashboard and editing form.
function nullableNumber(value) {
  if (value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatProfile(row) {
  return {
    userId: row.user_id,
    jerseyNumber: nullableNumber(row.jersey_number),
    position: row.position,
    weight: nullableNumber(row.weight),
    height: nullableNumber(row.height),
    classYear: row.class_year
  };
}

async function getProfile(userId) {
  const row = await profileRepo.findByUserId(userId);
  if (!row) throw httpError(404, "No profile yet");
  return formatProfile(row);
}

function optionalText(value, label) {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > 240) {
    throw httpError(400, `${label} must be text of at most 240 characters`);
  }
  return value.trim() || null;
}

function validateProfile(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw httpError(400, "Profile must be a JSON object");
  }
  // PUT is a full form save; null/omitted optional fields are blank.
  const jerseyNumber = body.jerseyNumber ?? null;
  const position = optionalText(body.position, "Position");
  const weight = body.weight ?? null;
  const height = body.height ?? null;
  const classYear = optionalText(body.classYear, "Class year");

  // Check optional numeric fields before sending them to PostgreSQL.
  if (jerseyNumber !== null && (!Number.isInteger(jerseyNumber) || jerseyNumber < 0 || jerseyNumber > 99)) {
    throw httpError(400, "Jersey number must be a whole number from 0 to 99");
  }
  if (weight !== null && (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0 || weight > 1000)) {
    throw httpError(400, "Weight must be greater than 0 and at most 1000 lbs");
  }
  if (height !== null && (typeof height !== "number" || !Number.isFinite(height) || height < 36 || height > 100)) {
    throw httpError(400, "Height must be between 36 and 100 inches");
  }
  return { jerseyNumber, position, weight, height, classYear };
}

async function saveProfile(userId, body) {
  const profile = validateProfile(body);
  // Save only after all fields have passed validation.
  const row = await profileRepo.saveProfile(userId, profile);
  return formatProfile(row);
}

module.exports = { getProfile, saveProfile };