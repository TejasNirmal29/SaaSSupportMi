# SaaSSupportMi — local + host helpers (staging / production)
#
# Usage:
#   make help
#   make bootstrap-prod          # on server, as root/sudo
#   make bootstrap-staging
#   make deploy-prod-first       # GitHub Actions first production deploy
#   make deploy-prod
#   make deploy-staging

.PHONY: help \
	bootstrap-prod bootstrap-staging \
	deploy-prod deploy-prod-first deploy-staging \
	typecheck build seed \
	ssh-check ports

SHELL := bash
ROOT := $(abspath .)
INFRA := $(ROOT)/infra
SUDOERS := $(INFRA)/sudoers/saassupportmi-deploy
BOOTSTRAP := $(INFRA)/scripts/bootstrap-host.sh

# Override: make ssh-check SSH_HOST=43.242.226.33
SSH_HOST ?= 43.242.226.33
SSH_USER ?= deploy
ifdef USERPROFILE
  SSH_KEY ?= $(USERPROFILE)/.ssh/deploy_key
else
  SSH_KEY ?= $(HOME)/.ssh/deploy_key
endif

help:
	@echo "SaaSSupportMi Make targets"
	@echo ""
	@echo "  Host bootstrap (run ON the Linux server with sudo):"
	@echo "    make bootstrap-prod       Create /opt/saassupportmi + data + scoped sudoers"
	@echo "    make bootstrap-staging    Create /opt/saassupportmi-staging + data"
	@echo ""
	@echo "  GitHub deploy (needs gh auth):"
	@echo "    make deploy-prod-first    Production workflow, first_deploy=true"
	@echo "    make deploy-prod          Production workflow (blue/green)"
	@echo "    make deploy-staging       Staging workflow"
	@echo ""
	@echo "  Local:"
	@echo "    make typecheck            Backend tsc"
	@echo "    make build                Backend + frontend build"
	@echo "    make seed                 Run prisma seed (dev env)"
	@echo "    make ssh-check            Ping deploy@server"
	@echo "    make ports                Show PORTS.md"
	@echo ""
	@echo "Ports: prod A 3008/8008 | prod B 3011/8010 | staging 3009/8009"
	@echo "Data:  /mnt/racca-data/saassupportmi[_staging]"

# ── Host bootstrap (must run as root on 43.242.226.33) ───────────────────────

bootstrap-prod:
	@test -f "$(BOOTSTRAP)" || { echo "Missing $(BOOTSTRAP)"; exit 1; }
	@test -f "$(SUDOERS)" || { echo "Missing $(SUDOERS)"; exit 1; }
	sudo bash "$(BOOTSTRAP)" production "$(SUDOERS)"

bootstrap-staging:
	@test -f "$(BOOTSTRAP)" || { echo "Missing $(BOOTSTRAP)"; exit 1; }
	sudo bash "$(BOOTSTRAP)" staging

# ── CI deploy ────────────────────────────────────────────────────────────────

deploy-prod-first:
	gh workflow run deploy.yml --ref production -f first_deploy=true
	@echo "Triggered production deploy (first_deploy=true). Watch: gh run watch"

deploy-prod:
	gh workflow run deploy.yml --ref production -f first_deploy=false
	@echo "Triggered production deploy. Watch: gh run watch"

deploy-staging:
	gh workflow run deploy-staging.yml --ref staging
	@echo "Triggered staging deploy. Watch: gh run watch"

# ── Local ────────────────────────────────────────────────────────────────────

typecheck:
	cd backend && npm run typecheck

build:
	cd backend && npm run build
	cd frontend && npm run build

seed:
	cd backend && npx dotenv -e .env.development -- npx tsx prisma/seed.mts

ssh-check:
	ssh -o BatchMode=yes -o ConnectTimeout=10 -i "$(SSH_KEY)" $(SSH_USER)@$(SSH_HOST) "echo OK; id; test -d /opt/saassupportmi && echo HAS_PROD || echo NO_PROD; test -d /opt/saassupportmi-staging && echo HAS_STAGING || echo NO_STAGING"

ports:
	@cat "$(INFRA)/PORTS.md"
