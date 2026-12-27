// Preview only. All inputs come from the current Map page's scoped markers.
const toolsPanel = document.createElement('section');
toolsPanel.id = 'toolsPanel';
toolsPanel.hidden = true;
toolsPanel.setAttribute('aria-label','Map tools');
const insights = action('Insights',showInsights);
insights.id = 'insights';
byId('locationCounter').append(insights);
const tools = action('Map tools',()=>{
    toolsMenu.hidden = !toolsMenu.hidden;
    tools.setAttribute('aria-expanded',String(!toolsMenu.hidden));
});
const toolsMenu = document.createElement('div');
toolsMenu.hidden = true;
toolsMenu.append(action('Area',()=>startArea(selectedStoreId && findScopedStore(selectedStoreId))));
const launcher = document.createElement('div');
launcher.id = 'toolsLauncher';
launcher.append(tools,toolsMenu);
mapSurface.append(launcher,toolsPanel);
const analysisLayer = L.layerGroup().addTo(map);
let draft = null, tour = null;
function toolText(tag,text){
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}
function toolHeader(title){
    toolsMenu.hidden = true;
    tools.setAttribute('aria-expanded','false');
    setMobileFiltersOpen(false);
    closeLookup();
    hidePeek();
    const header = toolText('header',title);
    const close = action('×',()=>closeTools());
    close.setAttribute('aria-label','Close '+title);
    header.append(close);
    toolsPanel.replaceChildren(header);
    toolsPanel.hidden = false;
    mapSurface.classList.add('tools-open');
    close.focus({preventScroll:true});
}
function closeTools(restore=true){
    const previous = draft;
    if(previous && restore) map.setView(previous.view,previous.zoom,{animate:false});
    draft = null;
    toolsPanel.hidden = true;
    mapSurface.classList.remove('tools-open','radius-preview','choosing-center');
    drawArea(activeArea);
    if(restore && previous && !previous.selected) syncUrlState();
    if(restore && previous?.selected){
        setSelectedStore(previous.selected);
        if(isMobileFiltersLayout()) focusSearchTarget(findScopedStore(previous.selected));
    }
    if(restore) (previous ? tools : insights).focus({preventScroll:true});
}
function filterSummary(){
    const filters = getFilterSelections();
    return Object.keys(groups).filter(k=>filters[k].length)
        .map(k=>groups[k]+' · '+filters[k].join(', ')).join(' / ') || 'All locations';
}
function showInsights(){
    toolHeader('Insights');
    const items = currentFilteredMarkers, total = pageScopeMarkers.length;
    const cities = new Set(items.map(i=>i.store.City).filter(Boolean));
    const counts = new Map();
    for(const {store} of items) if(store.StoreType) counts.set(store.StoreType,(counts.get(store.StoreType)||0)+1);
    const ranked = [...counts].sort(([a,x],[b,y])=>y-x || a.localeCompare(b,'en'));
    const share = toolText('div','');
    share.append(toolText('b',(total ? items.length*100/total : 0).toFixed(1)+'%'), '  '+items.length+' of '+total+' locations');
    toolsPanel.append(toolText('div',filterSummary()+(activeArea ? ' / '+(activeArea.km ? activeArea.km+' km':'Map area') : '')),
        share,toolText('small','Share of '+(mapView.brand?.label || 'network')+' locations on this page'),
        toolText('strong',counts.size+' categories · '+cities.size+' cities'));
    if(!items.length) toolsPanel.append(toolText('p','No matching locations. Go back to adjust filters or clear the area.'));
    function addRows(entries){
        for(const [name,count] of entries){
            const row = action(name,()=>{
                closeTools();
                setSelectedStore(null);
                setSelections({...getFilterSelections(),categories:[name]});
                applyFilters();
            });
            row.className = 'category-rank';
            const bar = document.createElement('i');
            bar.style.width = (100*count/ranked[0][1])+'%';
            row.append(bar,toolText('strong',count));
            toolsPanel.append(row);
        }
    }
    addRows(ranked.slice(0,5));
    const back = action('Back to filters',()=>{
        closeTools();
        setSelectedStore(null);
        if(isMobileFiltersLayout()) setMobileFiltersOpen(true);
        else setDesktopPanelCollapsed(false);
    });
    if(ranked.length>5) toolsPanel.append(action('Show '+(ranked.length-5)+' more categories',event=>{
        event.currentTarget.remove();
        addRows(ranked.slice(5));
        toolsPanel.append(back);
        toolsPanel.querySelectorAll('.category-rank')[5].focus();
    }));
    toolsPanel.append(back);
}
function readRadius(){
    const raw = new URLSearchParams(location.search).get('radius');
    if(currentView==='gallery' || !raw || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,[135],\d*$/.test(raw)) return null;
    const [lat,lng,km,id] = raw.split(',');
    if(Math.abs(lat)>90 || Math.abs(lng)>180) return null;
    const item = id && findScopedStore(id);
    const point = L.latLng(+lat,+lng);
    return {lat:+lat,lng:+lng,km:+km,id:item && item.marker.getLatLng().equals(point) ? id : ''};
}
function inRadius(item,area){
    return map.distance(item.marker.getLatLng(),area) <= area.km*1000;
}
function drawArea(area){
    analysisLayer.clearLayers();
    if(!area?.km) return;
    const ring = L.circle(area,{radius:area.km*1000,color:'#1555ed',weight:2,fillOpacity:.09,interactive:false}).addTo(analysisLayer);
    if(draft){
        for(const item of draft.items){
            L.circleMarker(item.marker.getLatLng(),{radius:6,weight:2,color:'white',fillOpacity:1,
                fillColor:inRadius(item,area)?'#1555ed':'#75859a',interactive:false}).addTo(analysisLayer);
        }
    }
    L.circleMarker(area,{radius:8,color:'#102546',fillColor:'white',fillOpacity:1,interactive:false}).addTo(analysisLayer);
    L.circleMarker(area,{radius:3,color:'#1555ed',interactive:false}).addTo(analysisLayer);
    return ring;
}
function refreshTools(){
    mapSurface.classList.toggle('radius-active',!!activeArea?.km);
    byId('searchAreaBtn').textContent = activeArea?.km ? 'Replace radius with this area' : 'Search this area';
    if(draft || tour) return;
    drawArea(activeArea);
    if(!toolsPanel.hidden) showInsights();
}
function addCenterButton(container,item){
    if(!toolsPanel.hidden && !draft) closeTools(false);
    if(selection || container.querySelector('.use-center')) return;
    const button = action('Set as center',()=>startArea(item));
    button.className = 'use-center';
    container.append(button);
}
function startArea(item){
    const area = activeArea?.km ? activeArea : null;
    draft = {view:map.getCenter(),zoom:map.getZoom(),selected:selectedStoreId,
        items:matching(getFilterSelections(),null),area};
    map.stop();
    map.closePopup();
    setSelectedStore(null);
    mapSurface.classList.add('radius-preview');
    if(item) setCenter(item.marker.getLatLng(),item.store.ID);
    else if(area) renderRadius(true);
    else chooseCenter();
}
function chooseCenter(){
    toolHeader('Area');
    mapSurface.classList.add('choosing-center');
    analysisLayer.clearLayers();
    const stores = document.createElement('select');
    stores.setAttribute('aria-label','Choose a location');
    stores.add(new Option('Choose a location…',''));
    for(const {store} of draft.items) stores.add(new Option('ID '+store.ID+' · '+store.StoreName,store.ID));
    stores.onchange = ()=>{
        const item = findScopedStore(stores.value);
        if(item) setCenter(item.marker.getLatLng(),stores.value);
    };
    toolsPanel.append(toolText('div','Tap the map or choose a location to set the center.'),stores,
        action('Use map center',()=>setCenter(map.getCenter())));
    if(activeArea) toolsPanel.append(action('Clear area',clearArea));
}
map.on('click',event=>{
    if(mapSurface.classList.contains('choosing-center')) setCenter(event.latlng);
});
function setCenter(point,id=''){
    const {lat,lng} = point.wrap();
    draft.area = {lat,lng,id,km:draft.area?.km || 3};
    renderRadius(true);
}
function clearArea(){
    closeTools(false);
    activeArea = null;
    areaPrompt = false;
    applyFilters();
}
function renderRadius(fitCircle){
    mapSurface.classList.remove('choosing-center');
    toolHeader('Area');
    const {area,items} = draft;
    const center = area.id && findScopedStore(area.id);
    const inside = items.filter(item=>inRadius(item,area)).sort((a,b)=>
        map.distance(area,a.marker.getLatLng())-map.distance(area,b.marker.getLatLng()));
    const applied = area === activeArea;
    toolsPanel.append(toolText('small',filterSummary()),toolText('strong',center ?
        'ID '+area.id+' · '+center.store.StoreName : area.lat.toFixed(5)+', '+area.lng.toFixed(5)),
        action('Set center on map',chooseCenter));
    const options = document.createElement('div');
    options.className = 'radius-options';
    for(const km of [1,3,5]){
        const count = items.filter(item=>inRadius(item,{...area,km})).length;
        const option = action(km+' km ('+count+')',()=>{
            if(area.km===km) return;
            draft.area = {...area,km};
            renderRadius(true);
            toolsPanel.querySelector('[aria-pressed=true]').focus();
        });
        option.setAttribute('aria-pressed',String(area.km===km));
        options.append(option);
    }
    const summary = toolText('strong',inside.length+' locations · '+new Set(inside.map(i=>i.store.StoreType).filter(Boolean)).size+' categories');
    summary.setAttribute('role','status');
    const key = toolText('small','Inside  ');
    key.className = 'radius-key';
    key.append(toolText('span','Outside'),' · Straight-line distance');
    toolsPanel.append(options,summary,key);
    if(!inside.length) toolsPanel.append(toolText('div','No locations. Try another center or a larger radius.'));
    if(activeArea && !activeArea.km) toolsPanel.append(toolText('small','Applying replaces the rectangular area.'));
    const primary = applied ? action('Add to shortlist',()=>{
        const size = saved.size;
        inside.forEach(item=>saved.add(item.store.ID));
        saveChanges();
        primary.textContent = (saved.size-size)+' added · '+saved.size+' saved';
        primary.disabled = true;
    }) : action('Apply area',()=>{
        activeArea = area;
        areaPrompt = false;
        draft = null;
        toolsPanel.hidden = true;
        applyFilters();
        startArea(null);
        draft.view = map.getCenter();
        draft.zoom = map.getZoom();
    });
    primary.disabled = applied && !inside.length;
    primary.className = 'tools-primary';
    const actions = document.createElement('div');
    actions.className = 'radius-options';
    actions.append(primary,action('Clear area',clearArea));
    toolsPanel.append(actions);
    const ring = drawArea(area);
    if(fitCircle){
        const mobile = isMobileFiltersLayout();
        map.fitBounds(ring.getBounds(),{animate:false,paddingTopLeft:[mobile?15:toolsPanel.offsetWidth+55,30],
            paddingBottomRight:[25,mobile?toolsPanel.offsetHeight+40:35]});
    }
}

// Present a snapshot without changing the live markers, filters, URL or shortlist.
const present = action('Present',()=>{
    if(!saved.size) return;
    if(!toolsMenu.hidden) tools.click();
    dialog.close();
    tour = {items:[...saved].map(findScopedStore),view:map.getCenter(),zoom:map.getZoom()};
    document.body.classList.add('presenting');
    showSlide(-1);
    exitTour.focus();
});
present.id = 'present';
dialog.querySelector('header').insertBefore(present,closeList);
const slide = document.createElement('section');
slide.id = 'slide';
const caption = document.createElement('div');
caption.setAttribute('aria-live','polite');
const previous = action('Previous',()=>showSlide(tour.index-1));
const next = action('Next',()=>showSlide(tour.index+1));
const overview = action('Overview',()=>showSlide(-1));
const exitTour = action('Exit ×',()=>endTour());
exitTour.id = 'exitTour';
byId('viewBrand').after(exitTour);
slide.append(caption,previous,overview,next);
mapSurface.append(slide);
function showSlide(index){
    const {items} = tour;
    if(index < -1 || index>=items.length) return;
    tour.index = index;
    const item = items[index];
    previous.disabled = index<=0;
    next.disabled = index===items.length-1;
    overview.disabled = !item;
    caption.replaceChildren(toolText('strong',item ? item.store.StoreName : 'Shortlist overview'),
        toolText('div',item ? (index+1)+' / '+items.length+' · ID '+item.store.ID+' · '+item.store.StoreType+' · '+item.store.City :
            items.length+' location'+(items.length===1?'':'s')));
    analysisLayer.clearLayers();
    const visible = item ? [item] : items;
    for(const point of visible){
        L.circleMarker(point.marker.getLatLng(),{radius:9,color:'white',weight:3,fillColor:'#1555ed',fillOpacity:1,interactive:false})
            .bindTooltip(toolText('strong','ID '+point.store.ID),{permanent:true,direction:'top',offset:[0,-9]})
            .addTo(analysisLayer);
    }
    map.fitBounds(visible.map(i=>i.marker.getLatLng()),{animate:false,maxZoom:item?16:14,
        paddingTopLeft:[42,60],paddingBottomRight:[42,slide.offsetHeight+45]});
}
function endTour(restore=true){
    if(restore) map.setView(tour.view,tour.zoom,{animate:false,reset:true});
    tour = null;
    document.body.classList.remove('presenting');
    drawArea(activeArea);
    if(restore) openList.focus({preventScroll:true});
}
window.addEventListener('keydown',event=>{
    if(tour){
        if(event.key==='Escape') endTour();
        else if(event.key==='ArrowRight') next.click();
        else if(event.key==='ArrowLeft') previous.click();
        else return;
        event.preventDefault();
        event.stopPropagation();
    }else if(event.key==='Escape' && !dialog.open){
        if(!toolsPanel.hidden) closeTools();
        else if(!toolsMenu.hidden) tools.click();
    }
},true);
// Keep the circle on Map only. Browser history restores it from the Map URL.
let pausedRadius = null;
window.addEventListener('popstate',()=>{
    pausedRadius = null;
    if(tour) endTour(false);
    if(!toolsPanel.hidden) closeTools(false);
});
byId('galleryViewBtn').addEventListener('click',()=>{
    if(!toolsPanel.hidden) closeTools();
    if(!toolsMenu.hidden) tools.click();
    if(activeArea?.km){
        pausedRadius = activeArea;
        activeArea = null;
        urlStateReady = false;
        applyFilters();
        urlStateReady = true;
    }
});
byId('mapViewBtn').addEventListener('click',()=>{
    if(!pausedRadius) return;
    activeArea = pausedRadius;
    pausedRadius = null;
    urlStateReady = false;
    applyFilters();
    urlStateReady = true;
});
