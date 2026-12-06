const form = document.querySelector('form')
const input = document.querySelector('#pairing')
const button = document.querySelector('button')
const status = document.querySelector('#status')

async function showStatus() {
  const saved = await chrome.storage.local.get('status')
  if (saved.status) status.textContent = saved.status
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.status) void showStatus()
})
void showStatus()

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  button.disabled = true
  try {
    const result = await chrome.runtime.sendMessage({ action: 'pair', value: input.value })
    if (!result?.ok) throw new Error(result?.error || '未能连接工作台')
    input.value = ''
    status.textContent = '已连接，等待工作台任务'
  } catch (error) {
    status.textContent = error.message
  } finally {
    button.disabled = false
  }
})
