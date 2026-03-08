#!/usr/bin/env bash
# scripts/remove-ssm.sh
# Deletes all SSM parameters for a given stage.
# Usage: STAGE=dev ./scripts/remove-ssm.sh

set -euo pipefail

STAGE="${STAGE:-dev}"
REGION="${REGION:-us-east-1}"
PREFIX="/prepvault/${STAGE}"

echo "🗑️  Removing all SSM parameters under ${PREFIX} in region=${REGION}"
read -rp "  Are you sure? (yes/no): " confirm
[ "$confirm" != "yes" ] && echo "Aborted." && exit 0

PARAMS=$(aws ssm get-parameters-by-path \
  --region "$REGION" \
  --path "$PREFIX" \
  --query "Parameters[*].Name" \
  --output text)

if [ -z "$PARAMS" ]; then
  echo "  No parameters found under ${PREFIX}"
  exit 0
fi

for param in $PARAMS; do
  aws ssm delete-parameter --region "$REGION" --name "$param" --no-cli-pager
  echo "  🗑️  Deleted: $param"
done

echo ""
echo "✅  All parameters removed."
