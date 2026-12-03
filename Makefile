# Port of the local npm registry used by `make local-*` (your apps use 3000).
REGISTRY_PORT ?= 4873

.PHONY: up down clean local-up local-publish local-down

up: ## Build, then rebuild packages on every change (Ctrl+C to stop)
	pnpm turbo run build
	pnpm turbo run dev

down: ## Stop a running `make up` and the local npm registry
	-pkill -f "turbo run dev"
	@SABIT_REGISTRY_PORT=$(REGISTRY_PORT) scripts/local-registry.sh down

local-up: ## Start a local npm registry and publish sabit to it (test `npm create sabit`)
	@SABIT_REGISTRY_PORT=$(REGISTRY_PORT) scripts/local-registry.sh up
	@SABIT_REGISTRY_PORT=$(REGISTRY_PORT) scripts/local-registry.sh publish

local-publish: ## Rebuild and republish sabit to the local registry after changes
	@SABIT_REGISTRY_PORT=$(REGISTRY_PORT) scripts/local-registry.sh publish

local-down: ## Stop the local npm registry
	@SABIT_REGISTRY_PORT=$(REGISTRY_PORT) scripts/local-registry.sh down

clean: ## Remove builds, node_modules, caches and the local registry
	# Deletes everything .gitignore lists, except env files and docs-dev/todos.json.
	git clean -fdX -e '!.env' -e '!*.local' -e '!todos.json'
