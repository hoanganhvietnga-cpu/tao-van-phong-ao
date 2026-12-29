#!/bin/zsh
# Khởi động máy chủ (nếu chưa chạy) rồi mở cửa sổ app.
D="${0:A:h}"; U="http://127.0.0.1:@@CONG@@/"
NODE=/opt/homebrew/bin/node; [ -x "$NODE" ] || NODE=/usr/local/bin/node; [ -x "$NODE" ] || NODE=$(command -v node)
if ! /usr/bin/curl -s -o /dev/null --max-time 1 "$U"api/state; then
  mkdir -p "$D/du-lieu"
  cd "$D" && PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" nohup "$NODE" server.js >> "$D/du-lieu/may-chu.log" 2>&1 &
  for i in 1 2 3 4 5 6 7 8 9 10; do /usr/bin/curl -s -o /dev/null --max-time 1 "$U"api/state && break; sleep 0.4; done
fi
# Cửa sổ riêng: macOS chỉ giữ một bản, mở lần nữa thì đưa cửa sổ cũ lên.
if [ -d "$D/Văn phòng @@NGAN@@.app" ]; then /usr/bin/open "$D/Văn phòng @@NGAN@@.app"
elif [ -d "/Applications/Google Chrome.app" ]; then /usr/bin/open -na "Google Chrome" --args --app="$U" --window-size=1512,945
else /usr/bin/open "$U"; fi
