import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const indexSource = await readFile(new URL('../index.js', import.meta.url), 'utf8')

test('migration target backends do not mark Bitable active before cutover', () => {
  assert.match(clientSource, /function isBitableActive\(migration\)\s*\{\s*return migration\?\.activeBackends\?\.includes\('bitable'\) && \['cutover', 'complete'\]\.includes\(migration\.state\)\s*\}/)
  assert.match(clientSource, /!isBitableActive\(migration\)[\s\S]*?预览迁移/)
  assert.match(clientSource, /isBitableActive\(migration\)[\s\S]*?应用索引来源/)
})

test('completed dual-backend migration does not keep showing the migration preview', () => {
  assert.match(clientSource, /function isBitableActive\(migration\)[\s\S]*?activeBackends\?\.includes\('bitable'\)[\s\S]*?\['cutover', 'complete'\]\.includes\(migration\.state\)/)
  assert.match(clientSource, /isBitableActive\(migration\)[\s\S]*?预览迁移/)
})

test('index entry offers every active backend instead of always opening the document', () => {
  assert.match(clientSource, /索引来源[\s\S]*?打开多维表格索引/)
  assert.match(clientSource, /label: '飞书文档索引'/)
  assert.match(clientSource, /label: '多维表格索引'/)
  assert.match(clientSource, /activeBackends\.includes\('document'\)[\s\S]*?activeBackends\.includes\('bitable'\)/)
})

test('migration completion presents a success message and a Bitable link', () => {
  assert.match(clientSource, /migrationNotice/)
  assert.match(clientSource, /迁移完成/)
  assert.match(clientSource, /migration\?\.bitableUrl/)
  assert.match(clientSource, /result\.bitableUrl/)
})

test('migration status exposes links for only committed index backends', () => {
  assert.match(indexSource, /const committed = \['cutover', 'complete'\]\.includes\(store\.migration\?\.state\)[\s\S]*?const activeBackends = committed/)
  assert.match(indexSource, /documentUrl: activeBackends\.includes\('document'\)[\s\S]*?store\.index\?\.url/)
  assert.match(indexSource, /bitableUrl: activeBackends\.includes\('bitable'\)[\s\S]*?store\.migration\?\.appToken/)
})
