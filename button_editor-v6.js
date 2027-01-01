/*!
 * Редактор кнопок для Lampa / ByLampa. Версия 1.5.0. ES5.
 * Долгое нажатие на кнопку карточки или Настройки -> Редактор кнопок.
 */
(function () {
    'use strict';

    if (window.plugin_button_editor_ready) return;
    window.plugin_button_editor_ready = true;

    var STORAGE_KEY = 'plugin_button_editor';
    var HIDDEN = 'be-hidden';
    var DEBOUNCE = 70;
    var contexts = [];

    // Системные кнопки в единственном экземпляре: ключ не зависит от языка
    var UNIQUE = {
        'button--play': 'Смотреть',
        'button--book': 'Избранное',
        'button--reaction': 'Реакции',
        'button--subscribe': 'Подписаться',
        'button--options': 'Ещё'
    };
    var FALLBACK = {
        'view--torrent': 'Торренты',
        'view--trailer': 'Трейлеры',
        'view--online': 'Онлайн'
    };

    /* ---------- Настройки ---------- */

    function load() {
        var data = Lampa.Storage.get(STORAGE_KEY, '{}');
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { data = {}; }
        }
        data = data || {};
        return {
            order: data.order || [],
            hidden: data.hidden || {},
            shown: data.shown || {}
        };
    }

    function save(data) {
        Lampa.Storage.set(STORAGE_KEY, data);
    }

    /* ---------- Распознавание кнопок ---------- */

    function normalize(text) {
        return String(text || '').toLowerCase().replace(/ё/g, 'е')
            .replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    }

    function label(el) {
        return String($(el).text() || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    }

    function systemClass(el) {
        var list = el.className.split(/\s+/);
        var i;
        for (i = 0; i < list.length; i++) {
            if (UNIQUE[list[i]]) return list[i];
        }
        for (i = 0; i < list.length; i++) {
            if (/^(view--|button--)/.test(list[i])) return list[i];
        }
        return '';
    }

    function otherClasses(el) {
        var skip = /^(full-start__button|selector|focus|hover|hide|traverse|be-hidden)$/;
        var list = el.className.split(/\s+/);
        var result = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i] && !skip.test(list[i])) result.push(list[i]);
        }
        return result.sort().join('.');
    }

    function keyOf(el) {
        var cls = systemClass(el);
        var text = normalize(label(el));

        if ($(el).hasClass('es-open')) return 'es-open';
        if (UNIQUE[cls]) return cls;
        if (!cls && !otherClasses(el) && (text === 'play' || text === 'смотреть')) return 'button--play';

        // Разные балансеры часто называются одинаково: различаем по подписи без номера версии
        var sub = normalize(el.getAttribute('data-subtitle'))
            .replace(/v?\d+(\.\d+)+/g, '').replace(/^\s+|\s+$/g, '');

        if (!cls && !text) {
            cls = otherClasses(el) || normalize($(el).find('svg').html()).slice(0, 80);
        }
        return cls + '|' + text + (sub ? '|' + sub : '');
    }

    function nameOf(el) {
        var cls = systemClass(el);
        if ($(el).hasClass('es-open')) return label(el) + ' (Серии + Торрент)';
        return label(el) || UNIQUE[cls] || FALLBACK[cls] || el.getAttribute('data-subtitle') || 'Кнопка';
    }

    /* ---------- Контекст карточки ---------- */

    function findRow(root) {
        return root.find('.full-start-new__buttons, .full-start__buttons')
            .not('.buttons--container').first();
    }

    // Кнопки из основной строки и из скрытого контейнера Lampa
    function collect(ctx) {
        var nodes = ctx.root.find('.full-start__button');
        var result = [];

        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var parent = el.parentNode;
            if (!el.__be) {
                el.__be = {
                    // штатные кнопки из меню «Смотреть»; кнопки плагинов показываем сразу
                    menu: parent !== ctx.row && /(^|\s)view--(torrent|trailer)(\s|$)/.test(el.className),
                    index: ctx.counter++,
                    home: parent,
                    selector: $(el).hasClass('selector'),
                    unhid: false,
                    display: null
                };
                bindLong(ctx, el);
            }
            result.push(el);
        }
        return result;
    }

    // Скрыта ли кнопка самой Lampa (без учета наших изменений)
    function isNativeHidden(el) {
        return el.__be.unhid || el.__be.menu || $(el).hasClass('hide');
    }

    // Группы по ключу: одна основная кнопка и ее дубли
    function groups(ctx) {
        var buttons = collect(ctx);
        var map = {};
        var list = [];

        function score(el) {
            return (isNativeHidden(el) ? 0 : 2) + ($(el).hasClass('button--play') ? 1 : 0);
        }

        for (var i = 0; i < buttons.length; i++) {
            var el = buttons[i];
            var key = keyOf(el);
            var id = '$' + key;

            if (!map[id]) {
                map[id] = { key: key, el: el, dups: [], position: i };
                list.push(map[id]);
            } else if (score(el) > score(map[id].el)) {
                map[id].dups.push(map[id].el);
                map[id].el = el;
            } else {
                map[id].dups.push(el);
            }
        }
        return list;
    }

    function isVisible(group, data) {
        if (data.hidden[group.key]) return false;
        if (data.shown[group.key]) return true;
        return !isNativeHidden(group.el);
    }

    function sortGroups(list, data) {
        function rank(group) {
            var index = data.order.indexOf(group.key);
            return index === -1 ? 10000 + group.position : index;
        }
        return list.sort(function (a, b) { return rank(a) - rank(b); });
    }

    /* ---------- Применение ---------- */

    function hideElement(el) {
        if (el.__be.display === null) el.__be.display = el.style.display || '';
        $(el).addClass(HIDDEN).removeClass('selector focus');
        el.style.setProperty('display', 'none', 'important');
    }

    function unhideElement(el) {
        if (el.__be.display !== null) {
            el.style.removeProperty('display');
            if (el.__be.display) el.style.display = el.__be.display;
            el.__be.display = null;
        }
        $(el).removeClass(HIDDEN);
        if (el.__be.selector) $(el).addClass('selector');
    }

    function restoreNativeHide(el) {
        if (el.__be.unhid) {
            $(el).addClass('hide');
            el.__be.unhid = false;
        }
    }

    function signature(ctx) {
        return $(ctx.row).children('.full-start__button').map(function () {
            return (this.__be ? this.__be.index : '?') +
                ($(this).hasClass('selector') && !$(this).hasClass('hide') ? '+' : '-');
        }).get().join(',');
    }

    function apply(ctx) {
        var data = load();
        var before = signature(ctx);
        var focused = $(ctx.row).children('.focus')[0];
        var list = sortGroups(groups(ctx), data);
        var desired = [];
        var i, j;

        for (i = 0; i < list.length; i++) {
            var group = list[i];
            var el = group.el;

            for (j = 0; j < group.dups.length; j++) hideElement(group.dups[j]);

            if (data.hidden[group.key]) {
                restoreNativeHide(el);
                // вытащенную из контейнера кнопку возвращаем на место
                if (el.parentNode !== el.__be.home) el.__be.home.appendChild(el);
                hideElement(el);
            } else if (data.shown[group.key]) {
                if ($(el).hasClass('hide')) {
                    $(el).removeClass('hide');
                    el.__be.unhid = true;
                }
                unhideElement(el);
                if (el.parentNode !== ctx.row) ctx.row.appendChild(el);
            } else if (isNativeHidden(el)) {
                unhideElement(el);
                restoreNativeHide(el);
                if (el.parentNode !== el.__be.home) el.__be.home.appendChild(el);
                $(el).removeClass('selector focus');
            } else {
                unhideElement(el);
                if (el.parentNode !== ctx.row) ctx.row.appendChild(el);
            }

            if (el.parentNode === ctx.row) desired.push(el);
        }

        if (data.order.length) reorder(ctx.row, desired);

        if (before !== signature(ctx)) refresh(ctx, focused);
    }

    // Только appendChild, и только если порядок действительно отличается
    function reorder(row, desired) {
        var current = $(row).children('.full-start__button').filter(function () {
            return desired.indexOf(this) !== -1;
        }).get();
        var i;

        for (i = 0; i < desired.length; i++) {
            if (current[i] !== desired[i]) break;
        }
        if (i === desired.length) return;

        for (i = 0; i < desired.length; i++) row.appendChild(desired[i]);
    }

    function isActive(ctx) {
        var active = Lampa.Activity.active();
        return !!(active && active.component === 'full' && active.activity &&
            active.activity.render()[0] === ctx.root[0]);
    }

    function refresh(ctx, wanted) {
        var controller = Lampa.Controller.enabled();
        if (!controller || controller.name !== 'full_start' || !isActive(ctx)) return;

        var current = wanted || ctx.root.find('.selector.focus')[0];

        Lampa.Controller.enable('full_start');

        if (!current || !$(current).hasClass('selector') || $(current).hasClass('hide')) {
            current = $(ctx.row).children('.selector').not('.hide')[0];
        }
        if (current) Lampa.Controller.collectionFocus(current, ctx.root);
    }

    /* ---------- Наблюдение за карточкой ---------- */

    function stableClasses(value) {
        return String(value || '').split(/\s+/).filter(function (c) {
            return c && c !== 'focus' && c !== 'hover' && c !== 'traverse';
        }).sort().join(' ');
    }

    function relevant(records) {
        for (var i = 0; i < records.length; i++) {
            var r = records[i];
            if (r.type === 'childList') {
                for (var j = 0; j < r.addedNodes.length; j++) {
                    var node = r.addedNodes[j];
                    if (node.nodeType === 1 && ($(node).hasClass('full-start__button') ||
                        $(node).find('.full-start__button').length)) return true;
                }
                continue;
            }
            if ($(r.target).hasClass('full-start__button') &&
                stableClasses(r.oldValue) !== stableClasses(r.target.className)) return true;
        }
        return false;
    }

    function run(ctx) {
        if (ctx.busy) return;
        ctx.busy = true;
        try {
            apply(ctx);
        } catch (e) {
            console.log('ButtonEditor', 'apply error', e && e.stack || e);
        }
        // Собственные изменения не должны запускать наблюдатель повторно
        if (ctx.observer) ctx.observer.takeRecords();
        ctx.busy = false;
        // после перестановки сразу ставим фокус на первую кнопку, без скачка
        focusFirst(ctx);
    }

    function schedule(ctx) {
        clearTimeout(ctx.timer);
        ctx.timer = setTimeout(function () { run(ctx); }, DEBOUNCE);
    }

    function destroy(ctx) {
        clearTimeout(ctx.timer);
        if (ctx.observer) ctx.observer.disconnect();
        var index = contexts.indexOf(ctx);
        if (index !== -1) contexts.splice(index, 1);
    }

    function attach(root) {
        var row = findRow(root)[0];
        if (!row) return null;

        for (var i = contexts.length - 1; i >= 0; i--) {
            if (contexts[i].root[0] === root[0]) {
                if (contexts[i].row === row) {
                    run(contexts[i]);
                    return contexts[i];
                }
                destroy(contexts[i]);
            } else if (!document.documentElement.contains(contexts[i].root[0])) {
                // карточки в фоне могут быть откреплены: отключаем только пустые
                if (!contexts[i].root.children().length) destroy(contexts[i]);
            }
        }

        var ctx = { root: root, row: row, counter: 0, busy: false, timer: null, observer: null };
        contexts.push(ctx);

        var Observer = window.MutationObserver || window.WebKitMutationObserver;
        if (Observer) {
            ctx.observer = new Observer(function (records) {
                if (ctx.busy || !relevant(records)) return;
                if (touched) return schedule(ctx);
                run(ctx);
            });
            ctx.observer.observe(root[0], {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class'],
                attributeOldValue: true
            });
        }

        run(ctx);
        return ctx;
    }

    function activeContext() {
        var active = Lampa.Activity.active();
        if (!active || active.component !== 'full' || !active.activity) return null;
        return attach(active.activity.render());
    }

    /* ---------- Фокус при открытии карточки ---------- */

    var touched = true;
    var focusTimers = [];

    function stopFirstFocus() {
        touched = true;
        while (focusTimers.length) clearTimeout(focusTimers.pop());
    }

    function focusFirst(ctx) {
        var controller = Lampa.Controller.enabled();
        if (touched || !controller || controller.name !== 'full_start' || !isActive(ctx)) return;

        var first = $(ctx.row).children('.selector').not('.hide')[0];
        if (first && !$(first).hasClass('focus')) Lampa.Controller.collectionFocus(first, ctx.root);
    }

    // Lampa и плагины расставляют фокус не сразу, поэтому проверяем несколько раз,
    // пока пользователь сам не нажал кнопку или не коснулся экрана
    function startFirstFocus(ctx) {
        stopFirstFocus();
        touched = false;
        focusFirst(ctx);
        [0, 100, 300, 700, 1200, 2000].forEach(function (delay) {
            focusTimers.push(setTimeout(function () { focusFirst(ctx); }, delay));
        });
    }

    function watchReturn() {
        if (!Lampa.Controller.listener) return;

        var previous = '';
        // из этих окон возвращаемся на ту же кнопку, а не на первую
        var overlay = /^(full_start|select|modal|keybord)$|^settings/;

        Lampa.Controller.listener.follow('toggle', function (e) {
            var from = previous;
            previous = e.name;

            for (var i = 0; i < contexts.length; i++) {
                var ctx = contexts[i];
                if (!isActive(ctx)) ctx.away = true;
                else if (e.name === 'full_start') {
                    if (ctx.away || !overlay.test(from)) {
                        ctx.away = false;
                        startFirstFocus(ctx);
                    } else focusFirst(ctx);
                }
            }
        });
    }

    /* ---------- Редактор ---------- */

    function bindLong(ctx, el) {
        var events = $._data && $._data(el, 'events');
        if ($(el).hasClass('es-open') || (events && events['hover:long'])) return;

        $(el).on('hover:long.button_editor', function () {
            openEditor(ctx, el);
        });
    }

    function reset(ctx) {
        save({ order: [], hidden: {}, shown: {} });
        if (!ctx) return;

        var buttons = collect(ctx).sort(function (a, b) {
            return a.__be.index - b.__be.index;
        });
        for (var i = 0; i < buttons.length; i++) {
            unhideElement(buttons[i]);
            restoreNativeHide(buttons[i]);
            buttons[i].__be.home.appendChild(buttons[i]);
        }
        run(ctx);
    }

    // Сохраняем места кнопок, которых нет в этой карточке
    function saveOrder(data, keys) {
        var next = 0;
        var result = [];
        var i;

        for (i = 0; i < data.order.length; i++) {
            if (keys.indexOf(data.order[i]) === -1) result.push(data.order[i]);
            else result.push(keys[next++]);
        }
        while (next < keys.length) result.push(keys[next++]);

        data.order = result;
        save(data);
    }

    function control(text, action) {
        return $('<div class="be-control selector"></div>').text(text).on('hover:enter', action);
    }

    function openEditor(ctx, origin) {
        var enabled = Lampa.Controller.enabled();
        var previous = enabled ? enabled.name : 'full_start';
        if (previous === 'modal') return;

        run(ctx);

        var html = $('<div class="be-editor"></div>');
        var items = sortGroups(groups(ctx), load());
        var rows = [];

        function focus(element) {
            Lampa.Controller.collectionSet(html);
            Lampa.Controller.collectionFocus(element, html);
        }

        function update() {
            var data = load();
            for (var i = 0; i < rows.length; i++) {
                var on = isVisible(rows[i].group, data);
                rows[i].node.toggleClass('be-row--off', !on);
                rows[i].toggle.text(on ? 'Скрыть' : 'Показать');
            }
        }

        function move(item, step, button) {
            var from = rows.indexOf(item);
            var to = from + step;
            if (to < 0 || to >= rows.length) return;

            rows.splice(from, 1);
            rows.splice(to, 0, item);

            for (var i = 0; i < rows.length; i++) html.find('.be-list')[0].appendChild(rows[i].node[0]);

            saveOrder(load(), rows.map(function (r) { return r.group.key; }));
            run(ctx);
            focus(button[0]);
        }

        function toggle(item) {
            var data = load();
            var key = item.group.key;

            if (isVisible(item.group, data)) {
                var count = rows.filter(function (r) { return isVisible(r.group, data); }).length;
                if (count <= 1) {
                    Lampa.Noty.show('Должна остаться хотя бы одна кнопка');
                    return;
                }
                delete data.shown[key];
                data.hidden[key] = true;
            } else {
                delete data.hidden[key];
                data.shown[key] = true;
            }

            save(data);
            run(ctx);
            update();
        }

        function addRow(group) {
            var node = $('<div class="be-row"><div class="be-icon"></div><div class="be-name"></div></div>');
            var item = { group: group, node: node };
            var subtitle = group.el.getAttribute('data-subtitle');
            var up, down;

            node.find('.be-icon').append($(group.el).children('svg, img').first().clone());
            node.find('.be-name').text(nameOf(group.el));
            if (subtitle) node.find('.be-name').append($('<small></small>').text(subtitle));

            up = control('▲', function () { move(item, -1, up); });
            down = control('▼', function () { move(item, 1, down); });
            item.toggle = control('', function () { toggle(item); });
            item.toggle.addClass('be-control--wide');

            node.append(up, down, item.toggle);
            html.find('.be-list').append(node);
            rows.push(item);
        }

        function close() {
            Lampa.Modal.close();
            Lampa.Controller.toggle(previous);
            run(ctx);

            if (previous === 'full_start') {
                var target = origin && $(origin).hasClass('selector') && !$(origin).hasClass('hide') ?
                    origin : $(ctx.row).children('.selector').not('.hide')[0];
                refresh(ctx, target);
            }
        }

        html.append('<div class="be-list"></div><div class="be-footer"></div>');
        for (var i = 0; i < items.length; i++) addRow(items[i]);

        html.find('.be-footer').append(
            control('Сбросить по умолчанию', function () {
                reset(ctx);
                close();
                Lampa.Noty.show('Кнопки восстановлены');
            }),
            control('Готово', close)
        );
        update();

        Lampa.Modal.open({
            title: 'Редактор кнопок',
            html: html,
            size: 'medium',
            onBack: close
        });
    }

    /* ---------- Запуск ---------- */

    function addStyles() {
        $('body').append('<style id="button-editor-style">' +
            '.full-start__button.be-hidden{display:none!important}' +
            '.be-row,.be-footer{display:flex;align-items:center;margin-bottom:.5em}' +
            '.be-icon{width:2em;height:2em;margin-right:.8em;flex-shrink:0}' +
            '.be-icon svg,.be-icon img{width:100%;height:100%}' +
            '.be-name{flex:1;min-width:0;word-wrap:break-word}' +
            '.be-name small{display:block;opacity:.5}' +
            '.be-row--off .be-icon,.be-row--off .be-name{opacity:.35}' +
            '.be-control{flex-shrink:0;min-width:2.6em;margin-left:.4em;padding:.6em .8em;' +
            'text-align:center;border-radius:.4em;background:rgba(255,255,255,.1)}' +
            '.be-control--wide{width:7.5em}' +
            '.be-control.focus{background:#fff;color:#000}' +
            '.be-footer{justify-content:flex-end;margin-top:1em}' +
            '</style>');
    }

    function addSettings() {
        if (!Lampa.SettingsApi) return;

        Lampa.SettingsApi.addComponent({
            component: 'button_editor',
            name: 'Редактор кнопок',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
                '<path d="M4 6h16M4 12h16M4 18h16"/></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'button_editor',
            param: { name: 'button_editor_open', type: 'button' },
            field: { name: 'Настроить кнопки', description: 'Для открытой карточки фильма или сериала' },
            onChange: function () {
                var ctx = activeContext();
                if (ctx) openEditor(ctx);
                else Lampa.Noty.show('Сначала откройте карточку фильма, затем настройки');
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'button_editor',
            param: { name: 'button_editor_reset', type: 'button' },
            field: { name: 'Сбросить по умолчанию', description: 'Исходный порядок и видимость' },
            onChange: function () {
                reset(activeContext());
                Lampa.Noty.show('Настройки кнопок сброшены');
            }
        });
    }

    function start() {
        addStyles();
        addSettings();

        ['keydown', 'mousedown', 'touchstart', 'wheel'].forEach(function (type) {
            document.addEventListener(type, stopFirstFocus, true);
        });

        Lampa.Listener.follow('full', function (e) {
            if (e.type !== 'complite' || !e.object || !e.object.activity) return;
            var ctx = attach(e.object.activity.render());
            if (ctx) {
                schedule(ctx);
                startFirstFocus(ctx);
            }
        });

        Lampa.Listener.follow('activity', function (e) {
            if (e.component !== 'full') return;
            var activity = e.object && e.object.activity;
            if (!activity) return;
            var root = activity.render();

            for (var i = contexts.length - 1; i >= 0; i--) {
                if (contexts[i].root[0] !== root[0]) continue;
                if (e.type === 'destroy') destroy(contexts[i]);
                else if (e.type === 'start' || e.type === 'archive') {
                    schedule(contexts[i]);
                    startFirstFocus(contexts[i]);
                }
            }
        });

        watchReturn();

        // плагин мог загрузиться при уже открытой карточке
        activeContext();
    }

    if (window.appready) start();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') start();
        });
    }
})();
