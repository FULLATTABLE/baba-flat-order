function clearProductsCache() {
  const cache = CacheService.getScriptCache();
  cache.removeAll(['products_v' + PropertiesService.getScriptProperties().getProperty('PRODUCTS_CACHE_VERSION') + '_roppon_',
                   'products_v' + PropertiesService.getScriptProperties().getProperty('PRODUCTS_CACHE_VERSION') + '_roppon_haru_']);
  // 確実にクリアするためバージョンを上げる
  const props = PropertiesService.getScriptProperties();
  const current = Number(props.getProperty('PRODUCTS_CACHE_VERSION') || '0');
  props.setProperty('PRODUCTS_CACHE_VERSION', String(current + 1));
  console.log('キャッシュクリア完了。新バージョン: ' + (current + 1));
}