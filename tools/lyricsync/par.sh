#!/bin/sh
# usage: P='{...}' TAG=b1 ./par.sh tune final
r=$(mktemp -d)
SHARD=0/2 ROWS=$r/a node eval-ws2.js "$1" "$2" & SHARD=1/2 ROWS=$r/b node eval-ws2.js "$1" "$2"; wait
node -e "const C=require('./evalcore.js');const fs=require('fs');const rows=[...JSON.parse(fs.readFileSync('$r/a')),...JSON.parse(fs.readFileSync('$r/b'))];C.summary(rows,process.argv[1]+' '+(process.env.P||''))" "$1 $2 $TAG"
