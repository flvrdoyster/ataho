// index.html?debug
(function () {
    if (!new URLSearchParams(location.search).has('debug')) return;

    const panel = document.createElement('form');
    panel.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:3000;display:flex;gap:6px;'
        + 'align-items:center;padding:8px;background:rgba(0,0,0,.8);color:#fff;font-size:14px';
    panel.innerHTML = '<label>소지금 <input type="number" value="825" min="0" max="9975" step="25" style="width:5em;font-size:16px"></label>'
        + '<button>엔딩 보기</button>';
    panel.addEventListener('keydown', (e) => e.stopPropagation());
    panel.addEventListener('submit', (e) => {
        e.preventDefault();
        document.activeElement.blur();
        introPending = false;
        stopping = false;
        exiting = false;
        dialogueQueue = [];
        dialogueOnComplete = null;
        closeModal();
        totalMoney = Number(panel.querySelector('input').value);
        startEnding();
    });
    document.body.appendChild(panel);

    // 입력칸 때문에 확대됐다가 풀리면 화면 크기를 다시 맞춘다
    if (window.visualViewport) {
        visualViewport.addEventListener('resize', () => window.dispatchEvent(new Event('resize')));
    }
})();
