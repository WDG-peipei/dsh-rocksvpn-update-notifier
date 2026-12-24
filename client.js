(function () {
  var loader = typeof globalThis !== 'undefined' ? globalThis.__ModuleLoader__ : undefined;
  if (!loader) return;

  loader.load({
    id: 'dsh-rocksvpn-update-notifier',
    factory: function (require) {
      var React = require('react');
      var h = React.createElement;
      var NS = 'rocksvpnUpdateNotifier';

      function formatTime(ms) {
        try {
          return new Date(ms).toLocaleString();
        } catch (e) {
          return '';
        }
      }

      function UpdateModal() {
        var alertState = React.useState(null);
        var alert = alertState[0], setAlert = alertState[1];
        var busyState = React.useState(false);
        var busy = busyState[0], setBusy = busyState[1];

        React.useEffect(function () {
          var alive = true;
          function check() {
            fetch('/api/rocksvpn-update/status', { cache: 'no-store' })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (data) {
                if (!alive) return;
                setAlert(data && data.alert ? data.alert : null);
              })
              .catch(function () {});
          }
          check();
          var timer = window.setInterval(check, 5000);
          return function () { alive = false; window.clearInterval(timer); };
        }, []);

        React.useEffect(function () {
          if (!alert) return;
          function onKey(e) {
            if (e.key === 'Escape') dismiss();
          }
          window.addEventListener('keydown', onKey);
          return function () { window.removeEventListener('keydown', onKey); };
        }, [alert, busy]);

        function dismiss() {
          if (!alert || busy) return;
          setBusy(true);
          fetch('/api/rocksvpn-update/ack', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: alert.id }),
          }).then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              if (data && data.ok) setAlert(null);
            })
            .catch(function () {})
            .then(function () { setBusy(false); });
        }

        if (!alert) return null;

        var accent = '#4f7cff';
        var cardStyle = {
          width: 'min(430px, 100%)',
          boxSizing: 'border-box',
          background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #ffffff))',
          color: 'var(--dsw-alias-label-primary, #111111)',
          border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.14))',
          borderRadius: '16px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.28)',
          padding: '24px 24px 20px',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
        };
        var badgeStyle = {
          display: 'inline-block',
          padding: '2px 8px',
          borderRadius: '999px',
          background: 'color-mix(in srgb, ' + accent + ' 14%, transparent)',
          color: accent,
          fontSize: '12px',
          fontWeight: 600,
          lineHeight: '18px',
        };
        var btnStyle = {
          width: '100%',
          marginTop: '20px',
          padding: '11px 16px',
          borderRadius: '10px',
          border: 'none',
          background: accent,
          color: '#ffffff',
          fontSize: '14px',
          fontWeight: 600,
          cursor: busy ? 'default' : 'pointer',
          opacity: busy ? 0.65 : 1,
        };

        return h('div', {
          role: 'presentation',
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 2147483000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: 'rgba(0, 0, 0, 0.45)',
          },
        }, h('div', {
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'rocksvpn-update-title',
          style: cardStyle,
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
            h('div', {
              'aria-hidden': 'true',
              style: {
                width: '40px', height: '40px', borderRadius: '12px', flex: '0 0 auto',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'color-mix(in srgb, ' + accent + ' 14%, transparent)',
                fontSize: '22px', lineHeight: 1,
              },
            }, '🚀'),
            h('div', { style: { minWidth: 0 } },
              h('div', { id: 'rocksvpn-update-title', style: { fontSize: '17px', fontWeight: 700, lineHeight: '24px' } }, '小火箭已更新'),
              h('div', { style: { marginTop: '2px', fontSize: '13px', color: 'var(--dsw-alias-label-secondary, #666666)' } }, 'Windows 端 RocksVPN 客户端')
            )
          ),
          h('div', { style: { marginTop: '18px', fontSize: '14px', lineHeight: '22px' } },
            '检测到小火箭客户端版本变化：'
          ),
          h('div', { style: { marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '14px' } },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary, #666666)' } }, alert.previous || '未知'),
            h('span', { 'aria-hidden': 'true', style: { color: 'var(--dsw-alias-label-secondary, #666666)' } }, '→'),
            h('span', { style: badgeStyle }, alert.version)
          ),
          h('div', { style: { marginTop: '12px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary, #666666)' } },
            '检测时间：' + formatTime(alert.detectedAt)
          ),
          h('div', { style: { marginTop: '10px', fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary, #666666)' } },
            '如正在使用代理，建议重新连接一次小火箭以应用新版本。此提醒点击后关闭，插件会继续监测下一次更新。'
          ),
          h('button', { type: 'button', style: btnStyle, disabled: busy, onClick: dismiss },
            busy ? '正在关闭…' : '我知道了'
          )
        ));
      }

      function apply(ctx) {
        ctx.slots.inject('shell.overlay', function () {
          return ctx.slots.register({
            name: 'shell.overlay',
            id: 'rocksvpn-update-notifier',
            order: 1000,
            locale: NS,
          }, UpdateModal);
        });
      }

      return { inject: ['slots'], apply: apply };
    },
  });
})();
