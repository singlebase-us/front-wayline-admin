.PHONY: help install build deploy

PNPM ?= pnpm
WRANGLER = $(PNPM) exec wrangler
CLOUDFLARE_ENV_FILE ?= ../back-wayline-ts/.env.dev

help:
	@printf '%s\n' \
		'make install          Install dependencies' \
		'make build            Build the production site into dist/' \
		'make deploy           Build and deploy to the Wayline Cloudflare account'

install:
	$(PNPM) install

build:
	$(PNPM) exec tsc -b
	$(PNPM) exec vite build --mode production

deploy: build
	@if [ -f "$(CLOUDFLARE_ENV_FILE)" ]; then \
		set -a; . "$(CLOUDFLARE_ENV_FILE)"; set +a; \
	fi; \
	$(WRANGLER) deploy
