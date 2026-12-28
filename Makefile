.PHONY: generate-test-data

COUNT ?= 5
OUT ?= ./test-data

generate-test-data:
	bun run scripts/generate-sessions.ts --count $(COUNT) --out $(OUT)
