import { httpGet } from '@/utils/request'
import { compareVer } from '@/utils'
import { name } from '../../package.json'
import { downloadFile, temporaryDirectoryPath } from '@/utils/fs'
import { getSupportedAbis, installApk } from '@/utils/nativeModules/utils'
import { APP_PROVIDER_NAME } from '@/config/constant'
import { PROJECT_REPOSITORY_URL } from '@/config/repository'

const releasesUrl = PROJECT_REPOSITORY_URL.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases?per_page=20'
const stableTag = /^v?(\d+\.\d+\.\d+)$/

const requestReleases = async(attempt = 1) => new Promise((resolve, reject) => {
  httpGet(releasesUrl, { timeout: 10000 }, (err, response, body) => {
    if (!err && response.statusCode === 200 && Array.isArray(body)) {
      resolve(body)
      return
    }
    if (attempt < 3 && (err || response.statusCode >= 500)) {
      requestReleases(attempt + 1).then(resolve, reject)
      return
    }
    reject(err || new Error('GitHub Releases returned ' + response.statusCode))
  })
})

export const getVersionInfo = async() => {
  const releases = await requestReleases()
  const published = []
  for (const release of releases) {
    const match = stableTag.exec(release.tag_name)
    if (release.draft || release.prerelease || !match) continue
    published.push({
      version: match[1],
      desc: typeof release.body === 'string' ? release.body : '',
      tag: release.tag_name,
      assets: Array.isArray(release.assets) ? release.assets : [],
    })
  }
  published.sort((a, b) => compareVer(b.version, a.version))
  const [latest, ...previous] = published
  if (!latest) throw new Error('No published stable release')

  const reportedAbis = typeof getSupportedAbis === 'function' ? await getSupportedAbis() : []
  const supportedAbis = [...reportedAbis, 'universal']
  const assetPrefix = `${name}-v${latest.version}-`
  const assets = latest.assets.filter(asset => asset.state === 'uploaded' && typeof asset.name === 'string' && asset.name.startsWith(assetPrefix))
  let apkUrl = null
  for (const abi of supportedAbis) {
    const asset = assets.find(asset => asset.name.endsWith(`-${abi}.apk`))
    if (!asset) continue
    apkUrl = `${PROJECT_REPOSITORY_URL}/releases/download/${encodeURIComponent(latest.tag)}/${encodeURIComponent(asset.name)}`
    break
  }

  return {
    version: latest.version,
    desc: latest.desc,
    history: previous.map(({ version, desc }) => ({ version, desc })),
    apkUrl,
  }
}

let apkSavePath = null

/** @param {string} url @param {(total: number, current: number) => void} [onDownload] */
export const downloadNewVersion = async(url, onDownload = () => {}) => {
  const savePath = `${temporaryDirectoryPath}/${name}.apk`
  apkSavePath = null

  const { promise } = downloadFile(url, savePath, {
    progressInterval: 500,
    connectionTimeout: 20000,
    readTimeout: 30000,
    begin({ contentLength }) {
      onDownload(contentLength, 0)
    },
    progress({ contentLength, bytesWritten }) {
      onDownload(contentLength, bytesWritten)
    },
  })
  const { statusCode, bytesWritten } = await promise
  if (statusCode !== 200 || bytesWritten <= 0) throw new Error('APK download failed: ' + statusCode)
  apkSavePath = savePath
  await updateApp()
}

export const updateApp = async() => {
  if (!apkSavePath) throw new Error('apk Save Path is null')
  await installApk(apkSavePath, APP_PROVIDER_NAME)
}
