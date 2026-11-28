import { createSSRApp } from 'vue'
import { SiteHeader, SiteFooter, MobileTabBar } from '../vendor/diuci-core/components/index.mjs'

const data = JSON.parse(document.getElementById('ciju-shell-data')?.textContent || '{}')
createSSRApp(SiteHeader, { currentSite: 'ciju' }).mount('#ciju-header')
createSSRApp(SiteFooter, { currentSite: 'ciju', leftHtml: data.leftHtml || '' }).mount('#ciju-footer')
createSSRApp(MobileTabBar, { currentSite: 'ciju' }).mount('#ciju-tabbar')
