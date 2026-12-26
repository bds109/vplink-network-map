// This setup runs inside the CSV completion callback, before initial rendering.
const byId = id => document.getElementById(id);
const groups = {states:'State',cities:'City',categories:'Category',brands:'Brand'};
const citySection = byId('stateFilterContainer').cloneNode(true);
citySection.innerHTML = citySection.innerHTML.replaceAll('State','City').replaceAll('state','city').replace('Citys','Cities');
citySection.id = 'cityFilterContainer';
citySection.dataset.filterSection = 'cities';
citySection.setAttribute('aria-labelledby','cityFilterHeading');
byId('stateFilterContainer').after(citySection);
FILTER_GROUPS.splice(1,0,{key:'cities',inputClass:'cityCheckbox',rowClass:'city-item',containerId:'cityFilter',
    sectionId:'cityFilterContainer',summaryId:'citySelectionSummary',toggleId:'toggleCityFilter'});
const cityInput = document.createElement('input');
cityInput.type = 'search';
cityInput.placeholder = 'Find a city';
cityInput.setAttribute('aria-label',cityInput.placeholder);
cityInput.id = 'findCity';
byId('cityFilter').before(cityInput);
cityInput.oninput = filterCityOptions;
byId('clearCityFilter').onclick = () => {
    cityInput.value = '';
    clearFilter('cities','clearCityFilter');
};
FILTER_GROUPS.forEach(group => {
    const toggle = byId(group.toggleId);
    toggle.hidden = false;
    toggle.setAttribute('aria-controls',group.containerId);
    const title = byId(group.sectionId).querySelector('.filter-section-title');
    title.before(toggle);
    const caption = document.createElement('span');
    caption.className = title.className;
    caption.id = title.id;
    caption.append(...title.childNodes);
    title.remove();
    toggle.replaceChildren(caption);
});
function action(label,handler){
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = handler;
    return button;
}
const fit = action('',fitResults);
fit.id = 'fitCities';
byId('clearAllFilters').before(fit);
const chips = document.createElement('div');
chips.id = 'mapChips';
const recovery = document.createElement('div');
recovery.id = 'mapRecovery';
recovery.setAttribute('aria-live','polite');
byId('filterSections').prepend(chips,recovery);
const returnActions = document.createElement('div');
returnActions.id = 'mapReturn';
byId('detailBackBtn').after(returnActions);
let expandedChips = false;
let excursion = history.state?.mapTrip || null;
function positionActions(){
    if(isMobileFiltersLayout()){
        mapSurface.append(chips,recovery,returnActions);
    }else{
        byId('filterSections').prepend(chips,recovery);
        byId('detailBackBtn').after(returnActions);
    }
}
positionActions();
matchMedia('(max-width:768px)').addEventListener('change',positionActions);
function restoreCities(params){
    const cities = params.getAll('city');
    document.querySelectorAll('.cityCheckbox').forEach(cb => cb.checked = cities.includes(cb.value));
}
function field(item,key){
    if(key === 'states') return stateNameMap[item.store.State];
    return key === 'cities' ? item.store.City : item.store.StoreType;
}
function accepts(item,key,values){
    if(!values.length) return true;
    if(key !== 'brands') return values.includes(field(item,key));
    return mapView.mode !== 'overview' || BRAND_CONFIG.some(b => values.includes(b.slug) && itemMatchesBrand(item,b));
}
function matching(selection,area = activeArea,except){
    return pageScopeMarkers.filter(item => {
        const {lat,lng} = item.marker.getLatLng();
        return (!area || (lng >= area.west && lng <= area.east && lat >= area.south && lat <= area.north)) &&
            Object.keys(groups).every(key => key === except || accepts(item,key,selection[key]));
    });
}
function setSelections(selection){
    for(const group of FILTER_GROUPS){
        document.querySelectorAll('.'+group.inputClass).forEach(cb => cb.checked = selection[group.key].includes(cb.value));
    }
}
function fitResults(){
    if(!currentFilteredMarkers.length) return;
    setMobileFiltersOpen(false);
    const left = isMobileFiltersLayout() ? 0 : byId('filter-panel').getBoundingClientRect().right;
    map.fitBounds(currentFilteredMarkers.map(item => item.marker.getLatLng()),{
        paddingTopLeft:[left+35,isMobileFiltersLayout()?175:55],paddingBottomRight:[45,85],maxZoom:16,animate:false
    });
}
function filterCityOptions(){
    const query = alias(cityInput.value);
    byId('cityFilter').querySelectorAll('.filter-item').forEach(row => {
        row.hidden = !normalizeSearchText(row.querySelector('input').value).includes(query);
    });
    byId('cityFilter').scrollTop = 0;
}
function renderActions(selection,count){
    const choices = [];
    for(const key of Object.keys(groups)){
        if(key === 'brands' && mapView.mode !== 'overview') continue;
        for(const value of selection[key]){
            const label = key === 'brands' ? BRAND_CONFIG.find(b => b.slug === value).label : value;
            const next = {...selection,[key]:selection[key].filter(v => v !== value)};
            choices.push({label,key,next,area:activeArea});
        }
    }
    if(activeArea) choices.push({label:'Map area',next:selection,area:null});
    chips.replaceChildren();
    recovery.replaceChildren();
    function remove(choice){
        activeArea = choice.area;
        areaPrompt = false;
        setSelections(choice.next);
        applyFilters();
    }
    choices.forEach((choice,index) => {
        if(index < 2 || expandedChips){
            const text = choice.label + (['states','cities'].includes(choice.key) ? ' · '+groups[choice.key] : '');
            chips.append(action(text+' ×',()=>remove(choice)));
        }
    });
    if(choices.length <= 2) expandedChips = false;
    if(choices.length > 2) chips.append(action(expandedChips?'Less':'+'+(choices.length-2),()=>{
        expandedChips = !expandedChips;
        renderActions(selection,count);
    }));
    fit.hidden = !selection.cities.length || !count;
    fit.textContent = 'Fit '+count+' location'+(count===1?'':'s');
    if(count) return;
    const title = document.createElement('strong');
    title.textContent = 'No matching locations';
    recovery.append(title);
    for(const choice of choices){
        choice.total = matching(choice.next,choice.area).length;
    }
    choices.sort((a,b)=>b.total-a.total).forEach(choice=>{
        if(choice.total) recovery.append(action('Remove '+choice.label+' · '+choice.total+' locations',()=>remove(choice)));
    });
    recovery.append(action('Clear all · '+pageScopeMarkers.length+' locations',()=>{
        activeArea = null;
        areaPrompt = false;
        clearAllUserFilters();
    }));
}
function alias(text){
    const q = normalizeSearchText(text);
    const names = {munich:'munchen',muenchen:'munchen',慕尼黑:'munchen',cologne:'koln',koeln:'koln',科隆:'koln',
        duesseldorf:'dusseldorf',杜塞尔多夫:'dusseldorf',柏林:'berlin',法兰克福:'frankfurt',汉堡:'hamburg',
        斯图加特:'stuttgart',波恩:'bonn',纽伦堡:'nurnberg',北威州:'nordrhein-westfalen'};
    return Object.hasOwn(names,q) ? names[q] : q;
}
// @end-before function restoreFilterFocus(
function updateFilterSection(group,selections){
    const open = expandedFilterSection === group.key;
    const values = selections[group.key];
    const list = byId(group.containerId);
    const toggle = byId(group.toggleId);
    byId(group.sectionId).hidden = group.key === 'brands' && mapView.mode === 'neutral';
    toggle.setAttribute('aria-expanded',String(open));
    list.hidden = !open;
    list.className = 'filter-list is-expanded';
    const available = list.querySelectorAll('input:not(:disabled)').length;
    byId(group.summaryId).textContent = group.key === 'brands' && mapView.brand ? ' · '+mapView.brand.label :
        ' · '+(values.length ? values.length+' selected' : available+' available');
}
function updateFilterSectionPresentation(selections){
    FILTER_GROUPS.forEach(group=>updateFilterSection(group,selections));
    cityInput.hidden = expandedFilterSection !== 'cities';
}
// @end-before function toggleFilterExpansion(
function renderFilterSections(selections,focusTarget){
    for(const group of FILTER_GROUPS){
        const key = group.key;
        const list = byId(group.containerId);
        const scope = matching(selections,activeArea,key);
        const options = key === 'cities' ? Array.from(new Set(pageScopeMarkers.map(item=>item.store.City).filter(Boolean)),
            value=>({value,label:value})) : filterItemsForGroup(group);
        const scroll = list.scrollTop;
        list.replaceChildren();
        for(const option of sortFilterItems(options,selections[key])){
            const selected = selections[key].includes(option.value);
            const count = scope.filter(item=>key === 'brands' ?
                itemMatchesBrand(item,BRAND_CONFIG.find(b=>b.slug===option.value)) : field(item,key)===option.value).length;
            const disabled = (key==='brands' && mapView.mode==='brand') || (!count && !selected);
            const row = document.createElement('div');
            row.className = group.rowClass+' filter-item'+(selected?' is-selected':'');
            row.innerHTML = '<label class="filter-chip filter-option" role="checkbox"><input type="checkbox" tabindex="-1"><span class="chip-name"></span><span class="chip-count"></span></label>';
            const label = row.firstChild;
            label.tabIndex = disabled ? -1 : 0;
            label.setAttribute('aria-disabled',String(disabled));
            label.setAttribute('aria-checked',String(selected));
            Object.assign(label.firstChild,{className:group.inputClass,value:option.value,checked:selected,disabled});
            label.children[1].textContent = option.label;
            label.children[2].textContent = count;
            list.append(row);
        }
        if(key === 'cities') filterCityOptions();
        list.scrollTop = scroll;
    }
    updateFilterSectionPresentation(selections);
    restoreFilterFocus(focusTarget);
}
// @end-before function clearFilter(
function applyFilters(focusTarget){
    const selections = getFilterSelections();
    const items = matching(selections);
    window.renderMarkers(items);
    updateStats(items);
    renderFilterSections(selections,focusTarget);
    renderActions(selections,items.length);
    updateMobileFilterButton(selections);
    updateResultsList(items);
    updateAreaControls();
    updateSelectedStoreView();
    updateStoreGallery(items);
    syncUrlState();
    return items;
}
// @end-before function replaceFilterDimension(
function renderSearchResults(matches,all = false){
    const results = byId('searchResults');
    const query = alias(byId('locationSearch').value);
    results.replaceChildren();
    function heading(text){
        const title = document.createElement('div');
        title.className = 'search-result-status';
        title.textContent = text;
        results.append(title);
    }
    function result(name,meta,handler){
        const button = action('',handler);
        button.className = 'search-result-button';
        button.setAttribute('role','option');
        for(const [style,text] of [['name',name],['meta',meta]]){
            const span = document.createElement('span');
            span.className = 'search-result-'+style;
            span.textContent = text;
            button.append(span);
        }
        results.append(button);
    }
    for(const key of ['cities','states']){
        const counts = new Map();
        for(const item of pageScopeMarkers){
            const value = field(item,key);
            if(value && normalizeSearchText(value).includes(query)) counts.set(value,(counts.get(value)||0)+1);
        }
        if(counts.size) heading(key === 'cities'?'Cities':'States');
        for(const [value,count] of counts){
            result(value,groups[key]+' · '+count+' locations',()=>choosePlace(key,value));
        }
    }
    heading('Locations · '+matches.length+' text matches');
    const placeCount = results.querySelectorAll('button').length;
    for(const {item} of matches.slice(0,all?matches.length:10)){
        const store = item.store;
        const outside = currentFilteredMarkers.includes(item)?'':'Outside current filters · ';
        result(store.StoreName,outside+'ID: '+store.ID+' · '+store.PostalCode+' '+store.City+' · '+store.Address,
            ()=>selectSearchResult(item));
    }
    if(!all && matches.length>10){
        const more = action('Show all '+matches.length+' matches',()=>{
            renderSearchResults(matches,true);
            results.querySelectorAll('button')[placeCount+10].focus();
        });
        more.className = 'show-matches';
        results.append(more);
    }
    results.hidden = false;
    byId('locationSearch').setAttribute('aria-expanded','true');
}
function closeLookup(){
    hideSearchResults();
    byId('locationSearch').blur();
    byId('locationSearch').value = '';
    setMobileSearchOpen(false);
    setMobileFiltersOpen(false);
}
function choosePlace(key,value){
    let next = {...getFilterSelections(),[key]:[value]};
    if(!matching(next).length){
        if(!confirm('No matches with the current filters. Switch to '+value+' and clear conflicting filters?')) return;
        const requested = next;
        next = {states:[],cities:[],categories:[],brands:requested.brands,[key]:[value]};
        if(!matching(next,null).length) next.brands = [];
        for(const other of ['states','cities','categories']){
            if(other !== key && matching({...next,[other]:requested[other]},null).length) next[other] = requested[other];
        }
        if(!matching(next).length) activeArea = null;
    }
    closeLookup();
    finishTrip();
    areaPrompt = false;
    cityInput.value = '';
    setSelections(next);
    applyFilters();
    fitResults();
}
// @end-before function panDesktopStoreIntoVisibleMap(
function adjustFiltersForSearchTarget(item){
    const next = getFilterSelections();
    for(const key of Object.keys(groups)){
        if(!accepts(item,key,next[key])) next[key] = key === 'states' ? [field(item,key)] : [];
    }
    setSelections(next);
}
// @end-before var viewportSyncTimer =
function selectSearchResult(item){
    if(!pageScopeMarkers.includes(item)) return;
    closeLookup();
    if(!currentFilteredMarkers.includes(item)){
        if(!excursion){
            const n = currentFilteredMarkers.length;
            const selected = getFilterSelections();
            excursion = {
                label:[...selected.cities,...selected.states][0] || 'locations',
                count:n,scroll:selectedStoreId?resultsScrollTop:byId('locationsList').scrollTop,
                panel:byId('filter-panel').scrollTop
            };
            syncUrlState();
            history.replaceState({...history.state,mapOrigin:excursion},'',location.href);
            history.pushState({mapTrip:excursion},'',location.href);
        }
        activeArea = null;
        areaPrompt = false;
        adjustFiltersForSearchTarget(item);
        applyFilters();
    }
    map.setView(item.marker.getLatLng(),16,{animate:false});
    selectStore(item);
}
function finishTrip(){
    if(excursion){
        excursion = null;
        history.replaceState({},'',location.href);
    }
    map.closePopup();
    setSelectedStore(null);
}
function showReturnActions(){
    returnActions.replaceChildren();
    byId('detailBackBtn').hidden = !!excursion;
    if(!excursion) return;
    const {label,count} = excursion;
    const note = document.createElement('strong');
    note.textContent = 'Outside current filters';
    returnActions.append(note,action('← Back to '+label+' · '+count+' result'+(count===1?'':'s'),()=>history.back()),
        action('Explore this area',()=>{
            const item = findScopedStore(selectedStoreId);
            if(item) replaceFilterDimension('.stateCheckbox',field(item,'states'));
            finishTrip();
            activeArea = null;
            areaPrompt = false;
            applyFilters();
            fitResults();
        }));
}
// @end-before function isMobileFiltersLayout(
function initializeSearch(){
    const input = byId('locationSearch');
    const results = byId('searchResults');
    byId('openSearchBtn').onclick = ()=>setMobileSearchOpen(true);
    byId('closeSearchBtn').onclick = ()=>setMobileSearchOpen(false);
    input.oninput = ()=>{
        const query = normalizeSearchText(input.value);
        if(query.length < 2) return hideSearchResults();
        renderSearchResults(findSearchResults(query));
        results.scrollTop = 0;
    };
    document.addEventListener('click',event=>{
        if(!event.composedPath().includes(byId('searchControl'))){
            if(isMobileFiltersLayout() && document.body.classList.contains('mobile-search-open')) setMobileSearchOpen(false);
            else hideSearchResults();
        }
    });
    byId('searchControl').addEventListener('keydown',event=>{
        if(event.isComposing) return;
        if(event.key === 'Escape'){
            hideSearchResults();
            if(isMobileFiltersLayout() && document.body.classList.contains('mobile-search-open')) setMobileSearchOpen(false);
            else input.focus();
            return;
        }
        if(results.hidden) return;
        const buttons = Array.from(results.querySelectorAll('button'));
        const index = buttons.indexOf(document.activeElement);
        if(event.key === 'Enter' && index < 0) buttons[0]?.click();
        if(event.key === 'ArrowDown' || event.key === 'ArrowUp'){
            event.preventDefault();
            const next = index + (event.key === 'ArrowDown'?1:-1);
            (buttons[next] || input).focus();
        }
    });
    // Restore city checkboxes before the shared view router reads the other URL dimensions.
    window.addEventListener('popstate',event=>{
        const params = new URLSearchParams(location.search);
        restoreCities(params);
        excursion = event.state?.mapTrip || null;
        if(params.get('view') === 'gallery') return;
        urlStateReady = false;
        map.stop();
        closeLookup();
        requestAnimationFrame(()=>{
            showReturnActions();
            const origin = event.state?.mapOrigin;
            if(origin){
                map.setView([Number(params.get("lat")),Number(params.get("lng"))],Number(params.get("z")),{animate:false,reset:true});
                byId('filter-panel').scrollTop = origin.panel;
                byId('locationsList').scrollTop = origin.scroll;
            }
        });
    });
}
