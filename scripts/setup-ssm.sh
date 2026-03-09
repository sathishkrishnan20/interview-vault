#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# scripts/setup-ssm.sh
#
# Populates AWS SSM Parameter Store with all PrepVault secrets.
# Run this ONCE before your first `npm run deploy`.
#
# Usage:
#   chmod +x scripts/setup-ssm.sh
#   ./scripts/setup-ssm.sh              # defaults to stage=dev, region=us-east-1
#   STAGE=prod REGION=eu-west-1 ./scripts/setup-ssm.sh
#
# Prerequisites:
#   - AWS CLI configured (`aws configure` or env vars AWS_ACCESS_KEY_ID etc.)
#   - jq installed (for JSON escaping the service account)
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

STAGE="${STAGE:-dev}"
REGION="${REGION:-ap-south-1}"
PREFIX="/prepvault/${STAGE}"

echo "🔧  Setting up SSM parameters for stage=${STAGE} region=${REGION}"
echo "    Prefix: ${PREFIX}"
echo ""

# Helper: put a SecureString parameter (silently overwrites if exists)
put_param() {
  local key="$1"
  local value="$2"
  local type="${3:-SecureString}"   # SecureString | String

  if [ -z "$value" ]; then
    echo "  ⚠️  Skipping ${key} — value is empty"
    return
  fi

  aws ssm put-parameter \
    --region "$REGION" \
    --name "${PREFIX}/${key}" \
    --value "$value" \
    --type "$type" \
    --overwrite \
    --no-cli-pager \
    --output text > /dev/null

  echo "  ✅  ${PREFIX}/${key}"
}

# ─── Prompt for values ────────────────────────────────────────────────────────
read_secret() {
  local prompt="$1"
  local var_name="$2"
  local default_val="${3:-}"

  if [ -n "${!var_name:-}" ]; then
    echo "  (using env \$${var_name})"
    return
  fi

  if [ -n "$default_val" ]; then
    read -rsp "  ${prompt} [${default_val}]: " val
    echo ""
    eval "${var_name}=\"${val:-$default_val}\""
  else
    read -rsp "  ${prompt}: " val
    echo ""
    eval "${var_name}=\"$val\""
  fi
}

echo "── General ──────────────────────────────────────────────────────────────"
read_secret "ALLOWED_ORIGINS (comma-separated, e.g. https://yourapp.com)" ALLOWED_ORIGINS "http://localhost:3000"

echo ""
echo "── Twitter / X ──────────────────────────────────────────────────────────"
read_secret "TWITTER_BEARER_TOKEN" TWITTER_BEARER_TOKEN

echo ""
echo "── Google Sheets ────────────────────────────────────────────────────────"
read_secret "GOOGLE_SPREADSHEET_ID" GOOGLE_SPREADSHEET_ID

echo "  GOOGLE_SERVICE_ACCOUNT_JSON — paste the full JSON in one line (or set env var):"
if [ -z "${GOOGLE_SERVICE_ACCOUNT_JSON:-}" ]; then
  # Try to read from file if path is provided
  if [ -n "${GOOGLE_SERVICE_ACCOUNT_PATH:-}" ] && [ -f "$GOOGLE_SERVICE_ACCOUNT_PATH" ]; then
    GOOGLE_SERVICE_ACCOUNT_JSON=$(cat "$GOOGLE_SERVICE_ACCOUNT_PATH" | jq -c .)
    echo "  (read from $GOOGLE_SERVICE_ACCOUNT_PATH)"
  else
    read -rp "  JSON: " GOOGLE_SERVICE_ACCOUNT_JSON
  fi
fi

echo ""
echo "── LLM ──────────────────────────────────────────────────────────────────"
read_secret "LLM_PROVIDER (openrouter|ollama)" LLM_PROVIDER "openrouter"
read_secret "OPENROUTER_API_KEY (leave blank if using Ollama)" OPENROUTER_API_KEY ""
read_secret "OPENROUTER_MODEL" OPENROUTER_MODEL "anthropic/claude-3-haiku"
read_secret "OLLAMA_BASE_URL (only needed if LLM_PROVIDER=ollama)" OLLAMA_BASE_URL "http://localhost:11434"
read_secret "OLLAMA_MODEL" OLLAMA_MODEL "llama3.1"
read_secret "LLM_MAX_TOKENS" LLM_MAX_TOKENS "1024"
read_secret "LLM_TEMPERATURE" LLM_TEMPERATURE "0.2"

# ─── Write to SSM ─────────────────────────────────────────────────────────────
echo ""
echo "── Writing to SSM Parameter Store ──────────────────────────────────────"

put_param "ALLOWED_ORIGINS"             "$ALLOWED_ORIGINS"             "String"
put_param "TWITTER_BEARER_TOKEN"        "$TWITTER_BEARER_TOKEN"        "SecureString"
put_param "GOOGLE_SPREADSHEET_ID"       "$GOOGLE_SPREADSHEET_ID"       "String"
put_param "GOOGLE_SERVICE_ACCOUNT_JSON" "$GOOGLE_SERVICE_ACCOUNT_JSON" "SecureString"
put_param "LLM_PROVIDER"                "$LLM_PROVIDER"                "String"
put_param "OPENROUTER_API_KEY"          "$OPENROUTER_API_KEY"          "SecureString"
put_param "OPENROUTER_MODEL"            "$OPENROUTER_MODEL"            "String"
put_param "OLLAMA_BASE_URL"             "$OLLAMA_BASE_URL"             "String"
put_param "OLLAMA_MODEL"                "$OLLAMA_MODEL"                "String"
put_param "LLM_MAX_TOKENS"             "$LLM_MAX_TOKENS"              "String"
put_param "LLM_TEMPERATURE"            "$LLM_TEMPERATURE"             "String"

echo ""
echo "✅  All parameters written to SSM!"
echo ""
echo "Next steps:"
echo "  1. npm install"
echo "  2. npm run deploy          # deploys to stage=${STAGE}"
echo "  3. Copy the API URL from the output above into your frontend .env.local"
echo ""
