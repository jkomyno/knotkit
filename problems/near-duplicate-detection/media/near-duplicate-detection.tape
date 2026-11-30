Output problems/near-duplicate-detection/media/near-duplicate-detection.mp4
Require bun
Set Shell "bash"
Set Theme "Catppuccin Mocha"
Set FontFamily "Hack Nerd Font Mono"
Set FontSize 22
Set Width 1180
Set Height 520
Set Padding 30
Set Framerate 24
Set WindowBar Colorful
Set TypingSpeed 18ms

Hide
Type "export PS1='$ ' COLORTERM=truecolor TERM=xterm-256color; unset NO_COLOR TERM_PROGRAM; clear"
Enter
Sleep 300ms
Show

Type "bun run --silent demo:problem:near-duplicate-detection --no-input"
Enter
Wait+Screen /MinHash banding scored 77 of 79,800 pairs/
Sleep 5s
