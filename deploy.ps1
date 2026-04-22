$src = "D:\BOScanner"
$dest = "\\posmaster\c\BOScanner"

# Copy server files
Copy-Item "$src\server\index.js" "$dest\server\index.js" -Force
Copy-Item "$src\server\db.js" "$dest\server\db.js" -Force
Copy-Item "$src\package.json" "$dest\package.json" -Force

# Copy client dist (remove old, copy new)
Remove-Item "$dest\client\dist\assets\*" -Force -ErrorAction SilentlyContinue
Copy-Item "$src\client\dist\index.html" "$dest\client\dist\index.html" -Force
Copy-Item "$src\client\dist\assets\*" "$dest\client\dist\assets\" -Force -Recurse

Write-Output "Deployed to $dest"
Get-ChildItem "$dest\client\dist\assets"
