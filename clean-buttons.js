(function () {
    'use strict';

    if (window.lampa_clean_buttons_ready) return;
    window.lampa_clean_buttons_ready = true;

    var CONFIG = {
        // Порядок кнопок слева направо (по тексту на кнопке, регистр не важен).
        // Кнопки, не указанные здесь, останутся в конце в исходном порядке.
        order: [
            'Смотреть',
            'Онлайн',
            'Торренты',
            'Play',
            'Трейлеры',
            'Избранное'
        ],
        // Кнопки, которые нужно полностью убрать с экрана
        hide: [
            'Оценить',
            'Реакции'
        ],
        // Убирать дубликаты кнопок с одинаковым названием (включая вторую Play)
        removeDuplicates: true
    };

    function normalize(str) {
        return (str || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function getButtonLabel($btn) {
        var span = $btn.find('span').first();
        var text = span.length ? span.text() : $btn.text();
        return normalize(text);
    }

    function organizeButtons(container) {
        if (!container || !container.length) return;

        var orderMap = {};
        CONFIG.order.forEach(function (name, idx) {
            orderMap[normalize(name)] = idx;
        });

        var hideMap = {};
        CONFIG.hide.forEach(function (name) {
            hideMap[normalize(name)] = true;
        });

        var buttons = container.children('.full-start__button, .selector').toArray();
        if (!buttons.length) return;

        var focusedEl = container.find('.selector.focus')[0];
        var seen = {};
        var visibleList = [];
        var hiddenList = [];

        buttons.forEach(function (el) {
            var $btn = $(el);
            var label = getButtonLabel($btn);

            // Системно скрытые заготовки самой Lampa не выводим наружу
            if ($btn.hasClass('hide') && orderMap[label] === undefined) {
                $btn.removeClass('selector');
                hiddenList.push(el);
                return;
            }

            // Отсекаем дубликат (например, второй экземпляр Play)
            if (CONFIG.removeDuplicates && label && seen[label]) {
                $btn.removeClass('selector').css('display', 'none');
                hiddenList.push(el);
                return;
            }

            if (label) {
                seen[label] = true;
            }

            // Скрытие кнопок из списка CONFIG.hide
            if (label && hideMap[label]) {
                $btn.removeClass('selector').css('display', 'none');
                hiddenList.push(el);
                return;
            }

            $btn.addClass('selector').css('display', '');
            visibleList.push({
                el: el,
                priority: orderMap[label] !== undefined ? orderMap[label] : 999
            });
        });

        visibleList.sort(function (a, b) {
            return a.priority - b.priority;
        });

        // Перестановка через appendChild сохраняет все навешанные обработчики кликов
        var dom = container[0];
        visibleList.forEach(function (item) {
            dom.appendChild(item.el);
        });
        hiddenList.forEach(function (el) {
            dom.appendChild(el);
        });

        // Обновляем карту навигации пульта без перехвата фокуса, если открыто модальное окно
        if (window.Lampa && Lampa.Controller && Lampa.Controller.enabled().name === 'full_start') {
            Lampa.Controller.enable('full_start');
            if (focusedEl && $(focusedEl).hasClass('selector') && Lampa.Controller.focus) {
                Lampa.Controller.focus(focusedEl);
            }
        }
    }

    function startPlugin() {
        Lampa.Listener.follow('full', function (e) {
            if (e.type !== 'complite') return;

            var render = e.object.activity.render();
            var container = render.find('.full-start-new__buttons, .full-start__buttons').first();
            if (!container.length) return;

            var isWorking = false;
            var run = function () {
                if (isWorking) return;
                isWorking = true;
                organizeButtons(container);
                isWorking = false;
            };

            run();

            // Ловим кнопки плагинов (Modss и др.), которые монтируются с задержкой
            var observer = new MutationObserver(function () {
                run();
            });

            observer.observe(container[0], { childList: true });

            setTimeout(function () {
                observer.disconnect();
            }, 3000);
        });
    }

    if (window.appready) {
        startPlugin();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') startPlugin();
        });
    }
})();
