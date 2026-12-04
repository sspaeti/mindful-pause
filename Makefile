# Mindful Pause: install helper, host manifest and evening timer.
# All targets derive from HOME so a test run can use a temp HOME.
LIBDIR     ?= $(HOME)/.local/lib/mindful-pause
CONFDIR    ?= $(HOME)/.config/mindful-pause
UNITDIR    ?= $(HOME)/.config/systemd/user
SYSTEMCTL  ?= systemctl --user
BROWSERS   ?= $(HOME)/.config/BraveSoftware/Brave-Origin $(HOME)/.config/BraveSoftware/Brave-Browser $(HOME)/.config/google-chrome $(HOME)/.config/chromium
HOST_NAME  := sh.ssp.mindful_pause
UNITS      := mindful-pause-evening.service mindful-pause-evening.timer
NOTE_DEFAULT := ~/notes/Daily Reflection.md

.PHONY: test id install uninstall

test:
	cd host && python3 -m unittest discover -s tests -v
	node --test extension/tests/

# Extension ID = first 32 hex of sha256(DER public key), 0-9a-f mapped to a-p.
id:
	@python3 -I -c 'import json,base64,hashlib,sys; k=json.load(open(sys.argv[1]))["key"]; h=hashlib.sha256(base64.b64decode(k)).hexdigest()[:32]; print("".join(chr(ord("a")+int(c,16)) for c in h))' extension/manifest.json

install:
	@set -e; \
	id=$$($(MAKE) -s id); \
	mkdir -p "$(LIBDIR)/mindful_pause"; \
	cp host/mindful_pause/*.py "$(LIBDIR)/mindful_pause/"; \
	install -m 755 host/mindful-pause-host "$(LIBDIR)/mindful-pause-host"; \
	for b in $(BROWSERS); do \
	  if [ -d "$$b" ]; then \
	    mkdir -p "$$b/NativeMessagingHosts"; \
	    python3 -I -c 'import sys; t=open(sys.argv[1]).read(); open(sys.argv[2],"w").write(t.replace("@HOST_PATH@",sys.argv[3]).replace("@EXT_ID@",sys.argv[4]))' \
	      host/$(HOST_NAME).json.in "$$b/NativeMessagingHosts/$(HOST_NAME).json" "$(LIBDIR)/mindful-pause-host" "$$id"; \
	    echo "host manifest: $$b/NativeMessagingHosts/$(HOST_NAME).json"; \
	  fi; \
	done; \
	mkdir -p "$(CONFDIR)"; \
	if [ ! -e "$(CONFDIR)/config" ]; then \
	  printf '%s\n' '# Mindful Pause config. Uncomment a line to change it.' \
	    '# note = $(NOTE_DEFAULT)' \
	    '# editor = nvim' \
	    '# vault =            (Obsidian vault name; empty = open by path)' > "$(CONFDIR)/config"; \
	  echo "wrote $(CONFDIR)/config"; \
	else echo "kept existing $(CONFDIR)/config"; fi; \
	mkdir -p "$(UNITDIR)"; \
	cp $(addprefix systemd/,$(UNITS)) "$(UNITDIR)/"; \
	$(SYSTEMCTL) daemon-reload; \
	$(SYSTEMCTL) enable --now mindful-pause-evening.timer; \
	echo; echo "Extension ID: $$id"; \
	echo "Next: brave://extensions -> Developer mode -> Load unpacked -> $(CURDIR)/extension"; \
	echo "The ID shown there must equal $$id."

uninstall:
	@-$(SYSTEMCTL) disable --now mindful-pause-evening.timer
	@for b in $(BROWSERS); do rm -f "$$b/NativeMessagingHosts/$(HOST_NAME).json"; done
	@rm -f "$(LIBDIR)"/mindful_pause/*.py "$(LIBDIR)"/mindful_pause/__pycache__/*.pyc "$(LIBDIR)/mindful-pause-host"
	@rmdir "$(LIBDIR)/mindful_pause/__pycache__" "$(LIBDIR)/mindful_pause" "$(LIBDIR)" 2>/dev/null || true
	@rm -f $(addprefix $(UNITDIR)/,$(UNITS))
	@-$(SYSTEMCTL) daemon-reload
	@echo "Removed. Kept $(CONFDIR)/config and the log."
