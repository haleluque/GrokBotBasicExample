#!/usr/bin/env node
// Runs the backend Maven Wrapper on any OS: npm scripts run in cmd.exe on Windows, which cannot start ./mvnw.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const args = process.argv.slice(2)
const [command, commandArgs] =
  process.platform === 'win32'
    ? ['cmd.exe', ['/d', '/c', 'backend\\mvnw.cmd', ...args]]
    : [path.join(root, 'backend', 'mvnw'), args]

const result = spawnSync(command, commandArgs, { cwd: root, stdio: 'inherit' })
process.exit(result.status ?? 1)
