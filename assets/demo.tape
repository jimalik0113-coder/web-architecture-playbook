# Charm VHS terminal recording tape (https://github.com/charmbracelet/vhs)
# Re-record demo GIF/MP4 locally with: vhs assets/demo.tape

Output assets/demo.gif
Set Shell "bash"
Set FontSize 16
Set Width 1100
Set Height 640
Set Padding 24
Set Theme "TokyoNight"
Set TypingSpeed 35ms

Type "# 1. Audit an AI-generated web app in milliseconds (26 OWASP & prod rules)"
Enter
Sleep 400ms
Type "npx github:jimalik0113-coder/web-architecture-playbook audit ./demo-app --strict"
Enter
Sleep 3.5s

Type "# 2. Catch the 130x Mean Trap & size DB pools before provisioning infra"
Enter
Sleep 400ms
Type "npx github:jimalik0113-coder/web-architecture-playbook advisor --dau 200000 --replicas 20 --bloom-items 5000000"
Enter
Sleep 3.5s

Type "# 3. Re-audit after applying Web Architecture Playbook"
Enter
Sleep 400ms
Type "npx github:jimalik0113-coder/web-architecture-playbook audit ./prod-app --strict"
Enter
Sleep 2.5s
