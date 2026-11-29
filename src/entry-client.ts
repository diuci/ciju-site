import { createSSRApp } from 'vue'
import { SiteHeader, SiteFooter, MobileTabBar } from '../vendor/diuci-core/components/index.mjs'

createSSRApp(SiteHeader, { currentSite: 'ciju' }).mount('#ciju-header')
createSSRApp(SiteFooter).mount('#ciju-footer')
createSSRApp(MobileTabBar, { currentSite: 'ciju' }).mount('#ciju-tabbar')
