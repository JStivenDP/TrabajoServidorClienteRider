(() => {
    const appState = {
        userSide: {},
        remoteSide: {},
        storedItems: [],
        selectedId: null
    };

    const $ = selector => document.getElementById(selector);

    function safeGet(selector, fallback = '') {
        const elem = $(selector);
        return elem ? elem.value : fallback;
    }

    function writeLog(area, content) {
        const elem = $(area);
        if (!elem) return;
        const line = document.createElement('div');
        line.textContent = content;
        line.className = 'log-line';
        elem.appendChild(line);
        elem.scrollTop = elem.scrollHeight;
    }

    function addActivity(target, text) {
        const elem = $(target);
        if (!elem) return;
        const bubble = document.createElement('div');
        bubble.className = 'action-bubble ' + (target === 'clienteAcciones' ? 'client' : 'server');
        bubble.textContent = text;
        elem.appendChild(bubble);
        elem.scrollTop = elem.scrollHeight;
    }

    function displayObject(area, data) {
        const elem = $(area);
        if (!elem) return;
        elem.textContent = JSON.stringify(data, null, 2);
    }

    function parsePath(input) {
        if (!input) return [];
        return Array.isArray(input) ? input : String(input).split('.');
    }

    function readValue(obj, path) {
        const steps = parsePath(path);
        return steps.reduce((acc, k) => (acc && typeof acc === 'object' ? acc[k] : undefined), obj);
    }

    function writeValue(obj, path, value) {
        const steps = parsePath(path);
        if (!steps.length) return;
        let current = obj;
        for (let i = 0; i < steps.length - 1; i++) {
            const k = steps[i];
            if (typeof current[k] !== 'object' || current[k] === null) current[k] = {};
            current = current[k];
        }
        current[steps[steps.length - 1]] = value;
    }

    function modifyKey(obj, path, newName) {
        const steps = parsePath(path);
        if (!steps.length) return obj;
        const last = steps.pop();
        const parent = steps.length ? readValue(obj, steps) : obj;
        if (!parent || typeof parent !== 'object') return obj;
        const items = Object.entries(parent);
        const updated = {};
        for (const [k, v] of items) {
            if (k === last) updated[newName] = v;
            else updated[k] = v;
        }
        if (!steps.length) return updated;
        const copy = JSON.parse(JSON.stringify(obj));
        let current = copy;
        for (let i = 0; i < steps.length - 1; i++) current = current[steps[i]];
        current[steps[steps.length - 1]] = updated;
        return copy;
    }

    function updateStoredKeys(path, newName) {
        appState.storedItems = appState.storedItems.map(item => modifyKey(item, path, newName));
    }

    function refreshKeyList(data) {
        const keySelect = $('keySelector');
        const nestedArea = $('nestedSelectors');
        if (!keySelect) return;
        keySelect.innerHTML = '';
        if (nestedArea) nestedArea.innerHTML = '';
        
        const defaultOption = document.createElement('option');
        defaultOption.value = '';
        defaultOption.textContent = '-- Selecciona campo --';
        keySelect.appendChild(defaultOption);
        
        Object.keys(data || {}).forEach(key => {
            const option = document.createElement('option');
            option.value = key;
            option.textContent = key;
            keySelect.appendChild(option);
        });
    }

    function createNestedSelectors(initialPath, source) {
        const container = $('nestedSelectors');
        if (!container) return;
        container.innerHTML = '';
        const root = initialPath && initialPath[0];
        if (!root) return;
        let currentPath = [root];
        let currentValue = readValue(source, currentPath);
        while (currentValue && typeof currentValue === 'object' && !Array.isArray(currentValue)) {
            const select = document.createElement('select');
            select.className = 'select nested';
            
            const defaultOption = document.createElement('option');
            defaultOption.value = '';
            defaultOption.textContent = '-- Selecciona --';
            select.appendChild(defaultOption);
            
            for (const key of Object.keys(currentValue)) {
                const option = document.createElement('option');
                option.value = key;
                option.textContent = key;
                select.appendChild(option);
            }
            
            const level = container.querySelectorAll('select').length;
            const expected = initialPath[level + 1];
            if (expected && Array.from(select.options).some(o => o.value === expected)) {
                select.value = expected;
            } else if (select.options.length > 1) {
                select.selectedIndex = 1;
            }
            
            select.onchange = (ev) => {
                const allSelects = Array.from(container.querySelectorAll('select'));
                const index = allSelects.indexOf(ev.target);
                const pathParts = [];
                const mainSelect = $('keySelector');
                if (mainSelect && mainSelect.value) pathParts.push(mainSelect.value);
                
                for (let i = 0; i <= index; i++) {
                    if (allSelects[i].value) pathParts.push(allSelects[i].value);
                }
                
                const direction = safeGet('direccion', 'cliente-servidor');
                const base = direction === 'cliente-servidor' ? appState.userSide : appState.remoteSide;
                createNestedSelectors(pathParts, base);
            };
            container.appendChild(select);
            if (select.value) {
                currentPath.push(select.value);
                currentValue = readValue(source, currentPath);
            } else {
                break;
            }
        }

        try {
            const finalPath = getCurrentPath();
            const direction = safeGet('direccion', 'cliente-servidor');
            const base = direction === 'cliente-servidor' ? appState.userSide : appState.remoteSide;
            const value = readValue(base, finalPath);
            const input = $('newValue');
            if (input) {
                if (value === undefined || value === null) {
                    input.value = '';
                } else if (typeof value === 'string') {
                    input.value = value;
                } else {
                    input.value = JSON.stringify(value);
                }
            }
        } catch (e) {
            console.warn('Error actualizando entrada:', e);
        }
    }

    function getCurrentPath() {
        const mainSelect = $('keySelector');
        const container = $('nestedSelectors');
        const path = [];
        if (!mainSelect || !mainSelect.value) return path;
        path.push(mainSelect.value);
        if (!container) return path;
        const selects = Array.from(container.querySelectorAll('select'));
        for (const select of selects) {
            if (select.value) path.push(select.value);
        }
        return path;
    }

    function clearLogs() {
        const clientLog = $('clienteLog');
        const serverLog = $('servidorLog');
        const clientActions = $('clienteAcciones');
        const serverActions = $('servidorAcciones');
        
        if (clientLog) clientLog.innerHTML = '';
        if (serverLog) serverLog.innerHTML = '';
        if (clientActions) clientActions.innerHTML = '';
        if (serverActions) serverActions.innerHTML = '';
    }

    async function fetchData() {
        clearLogs();
        
        const url = 'https://jsonplaceholder.typicode.com/users';
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const result = await response.json();
            
            appState.storedItems = result.map(item => JSON.parse(JSON.stringify(item)));
            appState.userSide = result[0] ? JSON.parse(JSON.stringify(result[0])) : {};
            appState.remoteSide = {};
            
            const idSelect = $('idSelector');
            if (idSelect) {
                idSelect.innerHTML = '';
                
                const defaultOption = document.createElement('option');
                defaultOption.value = '';
                defaultOption.textContent = '-- Selecciona usuario --';
                idSelect.appendChild(defaultOption);
                
                result.forEach(user => {
                    const option = document.createElement('option');
                    option.value = user.id;
                    option.textContent = `ID ${user.id}: ${user.name || 'Usuario'}`;
                    idSelect.appendChild(option);
                });
                
                idSelect.disabled = false;
                
                idSelect.onchange = () => {
                    const id = parseInt(idSelect.value, 10);
                    if (!id) return;
                    
                    const found = appState.storedItems.find(it => it.id === id);
                    if (found) {
                        appState.userSide = JSON.parse(JSON.stringify(found));
                        refreshKeyList(appState.userSide);
                        displayObject('estadoCliente', appState.userSide);
                        
                        const keySelect = $('keySelector');
                        if (keySelect && keySelect.value) {
                            createNestedSelectors([keySelect.value], appState.userSide);
                        }
                    }
                };
            }
            
            refreshKeyList(appState.userSide);
            displayObject('estadoCliente', appState.userSide);
            displayObject('estadoServidor', appState.remoteSide);
            writeLog('clienteLog', `Cliente: ${result.length} usuarios cargados`);
            writeLog('servidorLog', `Servidor: listo`);
            
        } catch (err) {
            writeLog('clienteLog', 'Error al obtener datos: ' + err.message);
            console.error('Error en fetchData:', err);
            
            appState.userSide = { error: 'No se pudieron cargar datos' };
            refreshKeyList(appState.userSide);
            displayObject('estadoCliente', appState.userSide);
        }
    }

    function sendData() {
        try {
            appState.remoteSide = JSON.parse(JSON.stringify(appState.userSide));
            displayObject('estadoServidor', appState.remoteSide);
            addActivity('clienteAcciones', 'Cliente aplica JSON.stringify() y envía datos');
            addActivity('servidorAcciones', 'Servidor aplica JSON.parse() y recibe datos');
        } catch (e) {
            alert('Error al enviar datos: ' + e.message);
            console.error('Error en sendData:', e);
        }
    }

    function modifyData() {
        const editMode = safeGet('editType', 'value');
        const direction = safeGet('direccion', 'cliente-servidor');
        const newValue = safeGet('newValue', '');
        
        try {
            const path = getCurrentPath();
            if (!path.length) {
                alert("Selecciona una clave en 'Campo' para editar");
                return;
            }
            
            const lastKey = path[path.length - 1];
            const isClient = direction === 'cliente-servidor';
            
            if (editMode === 'value') {
                let parsed;
                try {
                    parsed = JSON.parse(newValue);
                } catch {
                    parsed = newValue;
                }
                
                if (isClient) {
                    writeValue(appState.userSide, path, parsed);
                } else {
                    writeValue(appState.remoteSide, path, parsed);
                }
            } else {
                const newKey = (newValue || '').trim();
                if (!newKey) {
                    alert('Debes ingresar el nuevo nombre de la clave');
                    return;
                }
                
                if (isClient) {
                    appState.userSide = modifyKey(appState.userSide, path, newKey);
                    updateStoredKeys(path, newKey);
                    refreshKeyList(appState.userSide);
                } else {
                    appState.remoteSide = modifyKey(appState.remoteSide, path, newKey);
                    updateStoredKeys(path, newKey);
                    refreshKeyList(appState.remoteSide);
                }
            }
            
            if (isClient) {
                displayObject('estadoCliente', appState.userSide);
                addActivity('clienteAcciones', `Se editó ${editMode === 'value' ? 'valor' : 'clave'} en Cliente`);
            } else {
                displayObject('estadoServidor', appState.remoteSide);
                addActivity('servidorAcciones', `Se editó ${editMode === 'value' ? 'valor' : 'clave'} en Servidor`);
                addActivity('servidorAcciones', 'Servidor aplica JSON.stringify() y envía datos');
                appState.userSide = JSON.parse(JSON.stringify(appState.remoteSide));
                displayObject('estadoCliente', appState.userSide);
                addActivity('clienteAcciones', 'Cliente aplica JSON.parse() y recibe datos');
            }
            
            const input = $('newValue');
            if (input) input.value = '';
            
        } catch (err) {
            alert('Error al editar JSON: ' + err.message);
            console.error('Error en modifyData:', err);
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const keySelect = $('keySelector');
        if (keySelect) {
            keySelect.onchange = () => {
                const direction = safeGet('direccion', 'cliente-servidor');
                const base = direction === 'cliente-servidor' ? appState.userSide : appState.remoteSide;
                createNestedSelectors([keySelect.value], base);
            };
        }
        
        const directionSelect = $('direccion');
        if (directionSelect) {
            directionSelect.onchange = () => {
                const d = directionSelect.value;
                if (d === 'cliente-servidor') {
                    refreshKeyList(appState.userSide);
                } else {
                    refreshKeyList(appState.remoteSide);
                }
            };
        }
        
        fetchData();
    });

    window.enviarDatos = sendData;
    window.editarJSON = modifyData;
    window.obtenerDatos = fetchData;
})();