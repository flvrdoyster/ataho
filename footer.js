(function () {
    const emulatorScript = document.querySelector('script[data-emulator]');
    const emulatorType = emulatorScript ? emulatorScript.getAttribute('data-emulator') : null;

    const emulatorCredits = {
        '': 'Emulator by <a href="https://github.com/AZO234/NP2kai">NP2kai</a>',
        'pc98': 'Emulator by <a href="https://github.com/AZO234/NP2kai">NP2kai</a>',
        'dos': 'Emulator by <a href="https://github.com/nbarkhina/DosWasmX">DosWasmX</a>',
    };

    const items = [
        emulatorType !== null ? (emulatorCredits[emulatorType] || null) : null,
        '<span class="desktop-only">Code magic by AI</span>',
        '<span class="desktop-only">Rest by <a href="https://github.com/flvrdoyster">flvrdoyster</a></span>',
    ].filter(Boolean);

    const credits = items.map((item, i) => {
        if (i === 0) return item;
        const sepClass = item.includes('desktop-only') ? ' desktop-only' : '';
        return `<span class="footer-sep${sepClass}"> · </span>${item}`;
    }).join('');

    const footerHTML = `
        <p>© COMPILE / D4 Enterprise. All rights reserved.</p>
        <p class="footer-credits">${credits}</p>
    `;

    const install = createInstall();

    function createInstall() {
        if (!document.querySelector('link[rel="manifest"]')) return null;
        if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return null;

        const ua = navigator.userAgent;
        const isIOS = /iPad|iPhone|iPod/.test(ua)
            || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const inApp = /KAKAOTALK|NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|FB_IAB|Line\/|Twitter|Threads|everytimeApp/i.test(ua);

        const style = document.createElement('style');
        style.textContent = `
            html #footer p#install-row, html #footer p#install-hint { display: block; margin: 0 0 4px; font-size: 12px; line-height: 1.6; white-space: normal; word-break: keep-all; color: rgba(170, 170, 170, 1); }
            html #footer p#install-row[hidden], html #footer p#install-hint[hidden] { display: none; }
            #footer #install-link { color: rgba(170, 170, 170, 1); text-decoration: none; opacity: 1; pointer-events: auto; }
            #footer #install-link:hover { color: rgba(204, 204, 204, 1); text-decoration: underline; text-decoration-style: dotted; }
        `;
        document.head.appendChild(style);

        const row = document.createElement('p');
        row.id = 'install-row';
        row.hidden = true;
        const link = document.createElement('a');
        link.id = 'install-link';
        link.href = '#';
        link.setAttribute('role', 'button');
        link.textContent = '홈 화면에 추가';
        row.appendChild(link);
        const hint = document.createElement('p');
        hint.id = 'install-hint';
        hint.hidden = true;
        hint.textContent = "공유 버튼을 누르고 '홈 화면에 추가'를 선택하세요.";

        let deferred = null;

        function setVisible(on) {
            row.hidden = !on;
            if (!on) hint.hidden = true;
        }

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            deferred = e;
            setVisible(true);
        });

        window.addEventListener('appinstalled', () => {
            deferred = null;
            setVisible(false);
        });

        if (isIOS && !inApp) setVisible(true);

        link.addEventListener('click', (e) => {
            e.preventDefault();
            if (deferred) {
                const prompt = deferred;
                deferred = null;
                setVisible(false);
                prompt.prompt();
            } else if (isIOS) {
                hint.hidden = !hint.hidden;
            }
        });

        return [row, hint];
    }

    function injectFooter() {
        let footer = document.getElementById('footer');
        if (!footer) {
            footer = document.createElement('div');
            footer.id = 'footer';

            const mainWrapper = document.getElementById('main-wrapper') ||
                document.querySelector('.container') ||
                document.getElementById('app');

            if (mainWrapper && document.body.classList.contains('footer-static')) {
                mainWrapper.appendChild(footer);
            } else {
                document.body.appendChild(footer);
            }
        }
        footer.innerHTML = footerHTML;
        if (install) footer.prepend(...install);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectFooter);
    } else {
        injectFooter();
    }
})();