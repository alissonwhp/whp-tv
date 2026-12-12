#!/usr/bin/env bash
# WHP TV OS — instalador para TVs LG (webOS), rodando no Mac.
# Uso:  bash ~/Apps/instalar-na-lg.sh
# Pré-requisito na TV: app "Developer Mode" instalado, Dev Mode ON e Key Server ON.
set -e
cd "$(dirname "$0")"
IPK="WHP-TV-OS-1.0-LG.ipk"

say(){ printf "\n\033[1m▸ %s\033[0m\n" "$*"; }

[ -f "$IPK" ] || { echo "Arquivo $IPK não encontrado ao lado deste script."; exit 1; }

# 1) Ferramentas da LG (precisam do Node.js)
if ! command -v ares-install >/dev/null 2>&1; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "O Node.js não está instalado. Baixe a versão LTS em https://nodejs.org, instale e rode este script de novo."
    exit 1
  fi
  say "Instalando as ferramentas oficiais da LG (uma vez só)…"
  npm install -g @webos-tools/cli || sudo npm install -g @webos-tools/cli
fi

# 2) Conectar na TV
say "Dados da TV (aparecem no app Developer Mode da LG)"
read -r -p "IP da TV (ex.: 192.168.3.60): " TVIP
ares-setup-device --remove whptv >/dev/null 2>&1 || true
ares-setup-device --add whptv --info "{'host':'$TVIP','port':'9922','username':'prisoner'}"

say "Agora digite a Passphrase mostrada no app Developer Mode da TV (6 letras/números)"
ares-novacom --device whptv --getkey

# 3) Instalar e abrir
say "Instalando o WHP TV OS na LG…"
ares-install --device whptv "$IPK"
say "Abrindo…"
ares-launch --device whptv com.whp.tvos || true
say "Pronto! O WHP TV OS agora aparece na lista de apps da LG."
echo "Lembrete: o Modo Desenvolvedor da LG expira. Abra o app Developer Mode e use 'Extend' para renovar."
