#!/bin/sh
# Creates (or reuses) the Academy World subscription in Subbins LLC's Stripe account and prints the two Payment Link
# URLs to put in .env.production (VITE_STRIPE_LINK_USD / VITE_STRIPE_LINK_KRW). Uses the Stripe CLI login
# (`stripe login`); no key is stored in the repo or printed. Pass --test to create them in test mode instead.
#   sh scripts/stripe-setup.sh [--test]
set -eu
MODE="--live"; [ "${1:-}" = "--test" ] && MODE=""
S() { stripe "$@" $MODE; }
json() { python3 -I -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

PRODUCT=$(S products search --query "metadata['app']:'academy-world'" | json "(d.get('data') or [{}])[0].get('id','')")
if [ -z "$PRODUCT" ]; then
  PRODUCT=$(S products create -d "name=Academy World (per student)" \
    -d "description=AI speaking teacher with memory, AI front desk and parent reports. Billed per enrolled student per month." \
    -d "metadata[app]=academy-world" | json "d['id']")
fi
echo "product: $PRODUCT" >&2

price() { # currency amount nickname
  P=$(S prices search --query "product:'$PRODUCT' AND currency:'$1' AND active:'true'" | json "(d.get('data') or [{}])[0].get('id','')")
  if [ -z "$P" ]; then
    P=$(S prices create -d "product=$PRODUCT" -d "currency=$1" -d "unit_amount=$2" -d "recurring[interval]=month" \
      -d "nickname=$3" -d "metadata[app]=academy-world" | json "d['id']")
  fi
  echo "$P"
}
USD=$(price usd 2000 "Per student / month (US)")
KRW=$(price krw 25000 "Per student / month (Korea)")
echo "prices: $USD $KRW" >&2

link() { # price
  S payment_links create -d "line_items[0][price]=$1" -d "line_items[0][quantity]=1" \
    -d "line_items[0][adjustable_quantity][enabled]=true" -d "line_items[0][adjustable_quantity][minimum]=1" \
    -d "line_items[0][adjustable_quantity][maximum]=2000" \
    -d "metadata[app]=academy-world" \
    -d "after_completion[type]=hosted_confirmation" \
    -d "after_completion[hosted_confirmation][custom_message]=Thank you! Subbins LLC will activate your Academy World subscription and confirm by email." \
    | json "d['url']"
}
echo "VITE_STRIPE_LINK_USD=$(link "$USD")"
echo "VITE_STRIPE_LINK_KRW=$(link "$KRW")"
