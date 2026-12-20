#!/usr/bin/env bash
# Installs the toolchain MagicBlock's docs pin, on Ubuntu (WSL2 or GitHub Codespaces):
#   Rust 1.89.0 · Solana/Agave 3.1.9 · Anchor 1.0.2 (via avm) · Node 24
# Safe to re-run. Usage: bash scripts/setup-linux.sh (Codespaces runs it automatically)
set -euo pipefail

echo "==> System packages"
sudo apt-get update -y
sudo apt-get install -y build-essential pkg-config libudev-dev libssl-dev llvm libclang-dev protobuf-compiler curl git

echo "==> Rust"
if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain 1.89.0
fi
source "$HOME/.cargo/env"
rustup toolchain install 1.89.0 stable
rustup default 1.89.0

echo "==> Solana / Agave 3.1.9"
if ! command -v solana >/dev/null || ! solana --version | grep -q "3.1.9"; then
  sh -c "$(curl -sSfL https://release.anza.xyz/v3.1.9/install)"
fi
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
grep -q "solana/install/active_release" "$HOME/.bashrc" || \
  echo 'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"' >> "$HOME/.bashrc"

echo "==> Anchor 1.0.2 via avm"
if ! command -v avm >/dev/null; then
  cargo install --git https://github.com/solana-foundation/anchor avm --force
fi
avm install 1.0.2
avm use 1.0.2

echo "==> Node 24 (nvm)"
if [ ! -d "$HOME/.nvm" ]; then
  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
fi
export NVM_DIR="$HOME/.nvm"; source "$NVM_DIR/nvm.sh"
nvm install 24 && nvm alias default 24

echo "==> Devnet config + local keypair (devnet only, never fund with real SOL)"
solana config set --url devnet
[ -f "$HOME/.config/solana/id.json" ] || solana-keygen new --no-bip39-passphrase -o "$HOME/.config/solana/id.json"

echo
rustc --version; solana --version; anchor --version; node --version
echo "Done. Next: run 'anchor build' from the repo root."
