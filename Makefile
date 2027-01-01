# `make` on its own runs every check. The work is in scripts/.
.DEFAULT_GOAL := check
.PHONY: check check-backend check-frontend fix setup dev evals help

check: ; @scripts/check.sh
check-backend: ; @scripts/check.sh backend
check-frontend: ; @scripts/check.sh frontend
fix: ; @scripts/fix.sh
setup: ; @scripts/setup.sh
dev: ; @scripts/dev.sh

# Calls paid AI models, so nothing else may run it. Options: make evals ARGS="--repeat 3"
evals: ; @cd backend && venv/bin/python -m evals.run -v $(ARGS)

help:
	@echo "make         run every check (same as make check)"
	@echo "make check-backend, make check-frontend"
	@echo "make fix     fix formatting and lint"
	@echo "make setup   install everything, prepare the database, turn on the commit hook"
	@echo "make dev     start the backend and the frontend"
	@echo "make evals   measure parsing accuracy (calls paid AI models)"
