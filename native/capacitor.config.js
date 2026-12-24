/* Android keeps the website's address, so saved routes from older versions stay.
   iPhone uses localhost: Safari's engine gives location only to addresses it trusts. */
const ios = process.argv.includes('ios');
module.exports = {
  appId: 'in.oshwetank.traintrack',
  appName: 'TrainTrack',
  webDir: 'www',
  loggingBehavior: 'debug',
  server: ios ? {} : { hostname: 'oshwetank.github.io', androidScheme: 'https', appStartPath: '/start/index.html' },
  android: { allowMixedContent: false, backgroundColor: '#0b2130', webContentsDebuggingEnabled: false },
  ios: { backgroundColor: '#0b2130', contentInset: 'never', webContentsDebuggingEnabled: false },
  plugins: { LocalNotifications: { smallIcon: 'ic_stat_train', iconColor: '#24518C' }, SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover', style: 'DEFAULT' } },
};
