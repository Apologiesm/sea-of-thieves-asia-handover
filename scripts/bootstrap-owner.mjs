#!/usr/bin/env node
/**
 * Recreate the local Guardian account after a database reset.
 *
 * The destructive `supabase db reset` removes auth.users. This script reads
 * the owner credentials from .env.local, creates or updates the Supabase auth
 * account, and grants the owner role. It never prints the email or passwords.
 */
import fs from "node:fs";
import path from "node:path";

const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OWNER_LOGIN_EMAIL",
  "OWNER_LOGIN_PASSWORD",
  "OWNER_ACCESS_PASSWORD",
];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Missing owner configuration: ${missing.join(", ")}`);
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.OWNER_LOGIN_EMAIL;
const password = process.env.OWNER_LOGIN_PASSWORD;
const adminHeaders = {
  apikey: service,
  Authorization: `Bearer ${service}`,
  "Content-Type": "application/json",
};

function failure(phase, response, body) {
  const code = body?.error_code ?? body?.code ?? body?.error ?? "request_failed";
  return new Error(`${phase} failed (HTTP ${response.status}, ${code})`);
}

async function readJson(response) {
  return response.json().catch(() => ({}));
}

if (process.env.OWNER_LOGIN_ENABLED?.trim().toLowerCase() !== "true") {
  console.warn("Warning: OWNER_LOGIN_ENABLED is not true; the form stays hidden.");
}

const listResponse = await fetch(`${url}/auth/v1/admin/users?per_page=1000`, {
  headers: adminHeaders,
});
const list = await readJson(listResponse);
if (!listResponse.ok) throw failure("Listing auth users", listResponse, list);
const existing = (list.users ?? []).find(
  (user) => user.email?.toLowerCase() === email.toLowerCase(),
);

let userId;
let action;
if (existing) {
  const updateResponse = await fetch(`${url}/auth/v1/admin/users/${existing.id}`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ password, email_confirm: true }),
  });
  const update = await readJson(updateResponse);
  if (!updateResponse.ok) throw failure("Updating the owner account", updateResponse, update);
  userId = existing.id;
  action = "updated";
} else {
  const createResponse = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { user_name: "Guardian" },
    }),
  });
  const create = await readJson(createResponse);
  if (!createResponse.ok) throw failure("Creating the owner account", createResponse, create);
  userId = create.id;
  action = "created";
}

const roleResponse = await fetch(
  `${url}/rest/v1/user_roles?on_conflict=user_id,role`,
  {
    method: "POST",
    headers: {
      ...adminHeaders,
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify([{ user_id: userId, role: "owner" }]),
  },
);
if (!roleResponse.ok && roleResponse.status !== 409) {
  const roleError = await readJson(roleResponse);
  throw failure("Granting the owner role", roleResponse, roleError);
}

const roleCheckResponse = await fetch(
  `${url}/rest/v1/user_roles?user_id=eq.${userId}&role=eq.owner&select=role`,
  { headers: adminHeaders },
);
const roles = await readJson(roleCheckResponse);
if (!roleCheckResponse.ok) throw failure("Checking the owner role", roleCheckResponse, roles);
if (!Array.isArray(roles) || roles.length === 0) {
  throw new Error("The owner role was not granted.");
}

const loginResponse = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: {
    apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ email, password }),
});
const login = await readJson(loginResponse);
if (!loginResponse.ok) throw failure("Verifying the owner password", loginResponse, login);
if (!login.user?.id) throw new Error("The owner password did not return a user.");

console.log("Owner account ready.");
console.log(`  user: ${userId}`);
console.log(`  action: ${action}`);
console.log("  owner role: granted");
console.log("  password sign-in: ok");
console.log("Use OWNER_ACCESS_PASSWORD in the Guardian access form on /login.");
