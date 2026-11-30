import { useMemo, useState, useEffect, memo } from 'react'
import { View, ScrollView, TouchableOpacity } from 'react-native'

import { compareVer, sizeFormate } from '@/utils'
import { updateApp } from '@/utils/version'
import { createStyle } from '@/utils/tools'
import { useTheme } from '@/store/theme/hook'
import { type VersionInfo } from '@/store/version/state'
import Text from '@/components/common/Text'
import { Icon } from '@/components/common/Icon'
import MarkdownView from '@/components/common/MarkdownView'
import { useI18n } from '@/lang'
import { useVersionDownloadProgressUpdated, useVersionInfo, useVersionInfoIgnoreVersionUpdated } from '@/store/version/hook'
import { checkUpdate, downloadUpdate, hideModal, setIgnoreVersion } from '@/core/version'
import { BorderWidths } from '@/theme'

const currentVer = process.versions.app

const VersionItem = memo(({ version, desc }: VersionInfo) => {
  const theme = useTheme()
  return (
    <View style={{ ...styles.historyCard, backgroundColor: theme['c-main-background'], borderColor: theme['c-border-background'] }}>
      <Text size={13} color={theme['c-primary-font-active']} style={styles.historyVer}>
        v{version}
      </Text>
      <MarkdownView content={desc} fontSize={13} />
    </View>
  )
})

const Content = memo(({ newVersionInfo }: { newVersionInfo: VersionInfo | null }) => {
  const t = useI18n()
  const theme = useTheme()

  const history = useMemo(() => {
    if (!newVersionInfo?.history) return []
    const arr: VersionInfo[] = []
    for (const ver of newVersionInfo.history) {
      if (compareVer(currentVer, ver.version) < 0) arr.push(ver)
    }
    return arr
  }, [newVersionInfo])

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.versionChips}>
        <View style={{ ...styles.versionChip, backgroundColor: theme['c-main-background'], borderColor: theme['c-border-background'] }}>
          <Text size={11} color={theme['c-font-label']}>{t('version_label_current_ver')}</Text>
          <Text size={13} color={theme['c-font']} style={styles.versionNum}>v{currentVer}</Text>
        </View>
        {newVersionInfo?.version ? (
          <View style={{ ...styles.versionChip, backgroundColor: theme['c-primary-alpha-900'], borderColor: theme['c-primary-alpha-700'] }}>
            <Text size={11} color={theme['c-primary-font-active']}>{t('version_label_latest_ver')}</Text>
            <Text size={13} color={theme['c-primary-font-active']} style={styles.versionNum}>v{newVersionInfo.version}</Text>
          </View>
        ) : null}
      </View>

      {newVersionInfo?.desc ? (
        <View style={styles.section}>
          <Text size={12} color={theme['c-font-label']} style={styles.sectionLabel}>
            {t('version_label_change_log')}
          </Text>
          <View style={{ ...styles.mdCard, backgroundColor: theme['c-main-background'], borderColor: theme['c-border-background'] }}>
            <MarkdownView content={newVersionInfo.desc} fontSize={13} />
          </View>
        </View>
      ) : null}

      {history.length ? (
        <View style={styles.section}>
          <Text size={12} color={theme['c-font-label']} style={styles.sectionLabel}>
            {t('version_label_history')}
          </Text>
          <View style={styles.historyList}>
            {history.map((item, index) => (
              <VersionItem key={`${item.version}_${index}`} version={item.version} desc={item.desc} />
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  )
})

const VersionModal = ({ componentId }: { componentId: string }) => {
  const theme = useTheme()
  const t = useI18n()
  const versionInfo = useVersionInfo()
  const progress = useVersionDownloadProgressUpdated()
  const ignoreVersion = useVersionInfoIgnoreVersionUpdated()
  const [ignoreBtn, setIgnoreBtn] = useState({ text: t('version_btn_ignore'), show: true, disabled: false })
  const [closeBtnText, setCloseBtnText] = useState(t('version_btn_close'))
  const [confirmBtn, setConfirmBtn] = useState({ text: '', show: true, disabled: false })
  const [title, setTitle] = useState('')
  const [tip, setTip] = useState('')

  useEffect(() => {
    const ignoreBtnConfig = { ...ignoreBtn }
    if (versionInfo.isLatest) {
      setTitle(t('version_title_latest'))
      setTip('')
      ignoreBtnConfig.show = false
      setConfirmBtn({ text: t('version_btn_new'), show: false, disabled: true })
      setCloseBtnText(t('version_btn_close'))
    } else if (versionInfo.isUnknown) {
      setTitle(t('version_title_unknown'))
      setTip(t('version_tip_unknown'))
      ignoreBtnConfig.show = false
      setConfirmBtn({ text: t('version_btn_failed'), show: true, disabled: false })
      setCloseBtnText(t('version_btn_close'))
    } else {
      switch (versionInfo.status) {
        case 'downloading':
          setTitle(t('version_title_new'))
          setTip(t('version_btn_downloading', {
            total: sizeFormate(progress.total),
            current: sizeFormate(progress.current),
            progress: progress.total ? (progress.current / progress.total * 100).toFixed(2) : '0',
          }))
          if (ignoreBtnConfig.show) ignoreBtnConfig.show = false
          if (!confirmBtn.disabled) setConfirmBtn({ text: t('version_btn_update'), show: true, disabled: true })
          setCloseBtnText(t('version_btn_min'))
          break
        case 'downloaded':
          setTitle(t('version_title_update'))
          setTip('')
          if (ignoreBtnConfig.show) ignoreBtnConfig.show = false
          setConfirmBtn({ text: t('version_btn_update'), show: true, disabled: false })
          setCloseBtnText(t('version_btn_close'))
          break
        case 'checking':
          setTitle(t('version_title_checking'))
          setTip('')
          ignoreBtnConfig.show = false
          setConfirmBtn({ text: t('version_btn_new'), show: false, disabled: true })
          setCloseBtnText(t('version_btn_close'))
          break
        case 'error':
          setTitle(t('version_title_failed'))
          setTip(t('version_tip_failed'))
          ignoreBtnConfig.show = true
          ignoreBtnConfig.disabled = false
          setConfirmBtn({ text: t('version_btn_failed'), show: true, disabled: false })
          setCloseBtnText(t('version_btn_close'))
          break
        default:
          setTitle(t('version_title_new'))
          setTip('')
          ignoreBtnConfig.show = true
          ignoreBtnConfig.disabled = false
          setConfirmBtn({ text: t('version_btn_new'), show: true, disabled: false })
          setCloseBtnText(t('version_btn_close'))
          break
      }
    }
    ignoreBtnConfig.text = t(ignoreVersion == versionInfo.newVersion?.version ? 'version_btn_ignore_cancel' : 'version_btn_ignore')
    setIgnoreBtn(ignoreBtnConfig)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, versionInfo, ignoreVersion, progress])

  const handleCancel = () => {
    hideModal(componentId)
  }
  const handleIgnore = () => {
    if (!versionInfo.newVersion) return
    setIgnoreVersion(ignoreVersion != versionInfo.newVersion.version ? versionInfo.newVersion.version : null)
  }

  const handleConfirm = () => {
    if (versionInfo.isLatest || versionInfo.isUnknown) {
      void checkUpdate()
    } else if (versionInfo.status == 'downloaded') {
      void updateApp()
    } else if (versionInfo.status == 'idle' || versionInfo.status == 'error') {
      downloadUpdate()
    }
  }

  const downloadRatio = versionInfo.status === 'downloading' && progress.total > 0
    ? Math.min(100, Math.max(0, (progress.current / progress.total) * 100))
    : null

  return (
    <View style={styles.backdrop}>
      <TouchableOpacity style={styles.backdropDismiss} activeOpacity={1} onPress={handleCancel} />
      <View style={{ ...styles.sheet, backgroundColor: theme['c-content-background'] }}>
        <View style={styles.handleWrap}>
          <View style={{ ...styles.handle, backgroundColor: theme['c-border-background'] }} />
        </View>

        <View style={{ ...styles.header, borderBottomColor: theme['c-border-background'] }}>
          <Text size={16} color={theme['c-font']} style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <TouchableOpacity activeOpacity={0.65} onPress={handleCancel} style={styles.closeBtn}>
            <Icon name="close" size={16} color={theme['c-font-label']} />
          </TouchableOpacity>
        </View>

        <Content newVersionInfo={versionInfo.newVersion} />

        {tip.length ? (
          <View style={{ ...styles.tipBox, backgroundColor: theme['c-primary-alpha-900'] }}>
            <Text size={12} color={theme['c-primary-font-active']}>{tip}</Text>
            {downloadRatio != null ? (
              <View style={{ ...styles.progressTrack, backgroundColor: theme['c-content-background'] }}>
                <View style={{ ...styles.progressFill, width: `${downloadRatio}%`, backgroundColor: theme['c-primary'] }} />
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footer}>
          {ignoreBtn.show ? (
            <TouchableOpacity
              activeOpacity={0.72}
              disabled={ignoreBtn.disabled}
              onPress={handleIgnore}
              style={{
                ...styles.btn,
                backgroundColor: theme['c-main-background'],
                borderColor: theme['c-border-background'],
                borderWidth: BorderWidths.normal,
                opacity: ignoreBtn.disabled ? 0.45 : 1,
              }}
            >
              <Text size={14} color={theme['c-font-label']}>{ignoreBtn.text}</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.72}
            onPress={handleCancel}
            style={{
              ...styles.btn,
              backgroundColor: confirmBtn.show ? theme['c-main-background'] : theme['c-primary'],
              borderColor: theme['c-border-background'],
              borderWidth: confirmBtn.show ? BorderWidths.normal : 0,
            }}
          >
            <Text
              size={14}
              color={confirmBtn.show ? theme['c-font'] : '#ffffff'}
              style={confirmBtn.show ? undefined : styles.primaryBtnText}
            >
              {closeBtnText}
            </Text>
          </TouchableOpacity>

          {confirmBtn.show ? (
            <TouchableOpacity
              activeOpacity={0.78}
              disabled={confirmBtn.disabled}
              onPress={handleConfirm}
              style={{
                ...styles.btn,
                backgroundColor: theme['c-primary'],
                opacity: confirmBtn.disabled ? 0.45 : 1,
              }}
            >
              <Text size={14} color="#ffffff" style={styles.primaryBtnText}>
                {confirmBtn.text}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  )
}

const styles = createStyle({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.38)',
    justifyContent: 'flex-end',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '84%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: BorderWidths.normal,
  },
  title: {
    flex: 1,
    fontWeight: '700',
    paddingRight: 8,
  },
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 14,
  },
  versionChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  versionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: BorderWidths.normal,
  },
  versionNum: {
    fontWeight: '600',
  },
  section: {
    gap: 6,
  },
  sectionLabel: {
    paddingLeft: 4,
    fontWeight: '500',
  },
  mdCard: {
    borderRadius: 12,
    borderWidth: BorderWidths.normal,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  historyList: {
    gap: 10,
  },
  historyCard: {
    borderRadius: 12,
    borderWidth: BorderWidths.normal,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  historyVer: {
    fontWeight: '700',
  },
  tipBox: {
    marginHorizontal: 18,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    gap: 6,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 20,
  },
  btn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  primaryBtnText: {
    fontWeight: '600',
  },
})

export default VersionModal
