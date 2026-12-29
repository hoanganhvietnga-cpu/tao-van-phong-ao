#!/bin/zsh
# Đăng nhập Claude cho máy chạy. Làm một lần, máy tự nhớ. Không lưu mật khẩu ở đâu cả.
setopt null_glob; export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
for B in "$(command -v claude)" "$HOME/.claude/local/claude" "$HOME/Library/Application Support/Claude/claude-code-fixed"/*/claude.app/Contents/MacOS/claude; do
  if [ -x "$B" ]; then
    if "$B" auth status >/dev/null 2>&1; then echo "Máy chạy đã đăng nhập sẵn. Quay lại app bấm Thử lại."; else
      echo "Trình duyệt sẽ mở trang đăng nhập Claude. Bấm Authorize (Cho phép) rồi quay lại đây."
      "$B" auth login && echo "\nĐăng nhập xong. Quay lại app, việc sẽ tự chạy." || echo "\nChưa đăng nhập được."
    fi
    echo "Bấm phím bất kỳ để đóng."; read -k1; exit 0
  fi
done
echo "Không tìm thấy Claude Code trên máy. Cài Claude Code trước rồi chạy lại."; read -k1
