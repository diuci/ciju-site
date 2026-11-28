import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { SiteHeader, SiteFooter, MobileTabBar } from '../vendor/diuci-core/components/index.mjs'

export async function renderHeader() {
  return renderToString(createSSRApp(SiteHeader, { currentSite: 'ciju' }))
}

export async function renderFooter(leftHtml: string) {
  return renderToString(createSSRApp(SiteFooter, { currentSite: 'ciju', leftHtml }))
}

export async function renderTabBar() {
  return renderToString(createSSRApp(MobileTabBar, { currentSite: 'ciju' }))
}
