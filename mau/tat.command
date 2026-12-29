#!/bin/zsh
# Tắt đúng văn phòng này: chỉ dừng tiến trình đang chạy từ thư mục này.
D="${0:A:h}"; pkill -x "@@EXEC@@"; sleep 1; n=0
for P in $(lsof -ti tcp:@@CONG@@ -sTCP:LISTEN); do
  [ "$(lsof -a -p $P -d cwd -Fn | sed -n 's/^n//p')" = "$D" ] && kill $P && n=1
done
[ $n = 1 ] && echo "Đã tắt văn phòng." || echo "Văn phòng không chạy."
