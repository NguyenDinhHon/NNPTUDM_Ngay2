(function () {
    'use strict';

    const productListEl = document.getElementById('product-list');
    const statusEl = document.getElementById('status');
    const emptyStateEl = document.getElementById('emptyState');
    const emptyStateTextEl = document.getElementById('emptyStateText');
    const searchInputEl = document.getElementById('searchInput');
    const tableWrapperEl = document.getElementById('tableWrapper');

    /** Danh sách gốc từ db.json */
    let allProducts = [];
    /** Sắp xếp hiện tại: { sort: 'name'|'price'|'category', dir: 'asc'|'desc' } */
    let currentSort = { sort: 'name', dir: 'asc' };
    /** Trang hiện tại (1-based) */
    let currentPage = 1;

    /**
     * Gọi API (file db.json) và trả về dữ liệu dạng mảng sản phẩm
     */
    async function loadData() {
        const res = await fetch('db.json');
        if (!res.ok) {
            throw new Error('Không thể tải db.json. Hãy chạy qua local server (vd: Live Server, npx serve).');
        }
        const data = await res.json();
        return Array.isArray(data) ? data : [data];
    }

    /**
     * Cập nhật trạng thái UI (loading / success / error)
     */
    function setStatus(message, type) {
        if (statusEl) {
            statusEl.textContent = message;
            statusEl.className = 'text-muted small' + (type === 'error' ? ' text-danger' : type === 'success' ? ' text-success' : '');
        }
    }

    function escapeHtml(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function formatPrice(price) {
        return new Intl.NumberFormat('vi-VN', {
            style: 'currency',
            currency: 'VND'
        }).format(price);
    }

    /**
     * Lọc sản phẩm theo từ khóa tìm kiếm (tên)
     */
    function filterBySearch(products, query) {
        if (!query || typeof query !== 'string') return products;
        const q = query.trim().toLowerCase();
        if (q === '') return products;
        return products.filter(function (p) {
            const title = (p.title || '').toLowerCase();
            const slug = (p.slug || '').toLowerCase();
            return title.indexOf(q) !== -1 || slug.indexOf(q) !== -1;
        });
    }

    /**
     * Sắp xếp mảng sản phẩm theo currentSort
     */
    function sortProducts(products) {
        const sort = currentSort.sort;
        const dir = currentSort.dir === 'desc' ? -1 : 1;
        return products.slice().sort(function (a, b) {
            let va, vb;
            if (sort === 'name') {
                va = (a.title || '').toLowerCase();
                vb = (b.title || '').toLowerCase();
                return dir * (va < vb ? -1 : va > vb ? 1 : 0);
            }
            if (sort === 'price') {
                va = typeof a.price === 'number' ? a.price : parseFloat(a.price) || 0;
                vb = typeof b.price === 'number' ? b.price : parseFloat(b.price) || 0;
                return dir * (va - vb);
            }
            if (sort === 'category') {
                va = (a.category && a.category.name || '').toLowerCase();
                vb = (b.category && b.category.name || '').toLowerCase();
                return dir * (va < vb ? -1 : va > vb ? 1 : 0);
            }
            return 0;
        });
    }

    /**
     * Lấy danh sách đã lọc + sắp xếp (toàn bộ, chưa phân trang)
     */
    function getFilteredAndSortedProducts() {
        const filtered = filterBySearch(allProducts, searchInputEl ? searchInputEl.value : '');
        return sortProducts(filtered);
    }

    /**
     * Lấy số sản phẩm mỗi trang từ dropdown
     */
    function getPerPage() {
        const el = document.getElementById('perPageSelect');
        if (!el) return 10;
        const n = parseInt(el.value, 10);
        return isNaN(n) || n < 1 ? 10 : n;
    }

    /**
     * Lấy danh sách danh mục duy nhất từ allProducts
     */
    function getUniqueCategories() {
        const seen = {};
        const list = [];
        allProducts.forEach(function (p) {
            const cat = p.category;
            if (cat && cat.name && !seen[cat.name]) {
                seen[cat.name] = true;
                list.push({ id: cat.id, name: cat.name, slug: cat.slug || cat.name.toLowerCase().replace(/\s+/g, '-') });
            }
        });
        return list;
    }

    /**
     * Tạo một dòng <tr> cho sản phẩm trong bảng (có nút Sửa / Xóa)
     */
    function createProductRow(product) {
        const tr = document.createElement('tr');
        const imgUrl = product.images && product.images[0]
            ? product.images[0]
            : 'https://placehold.co/60x60?text=No+Image';
        const categoryName = product.category && product.category.name ? product.category.name : 'N/A';
        const price = typeof product.price === 'number' ? product.price : parseFloat(product.price) || 0;
        const pid = escapeHtml(String(product.id));

        tr.innerHTML =
            '<td><img src="' + escapeHtml(imgUrl) + '" alt="" loading="lazy"></td>' +
            '<td>' + pid + '</td>' +
            '<td>' + escapeHtml(product.title || '') + '</td>' +
            '<td><span class="badge-category">' + escapeHtml(categoryName) + '</span></td>' +
            '<td class="fw-semibold text-success">' + formatPrice(price) + '</td>' +
            '<td class="text-desc" title="' + escapeHtml(product.description || '') + '">' + escapeHtml(product.description || '') + '</td>' +
            '<td><div class="d-flex gap-1">' +
            '<button type="button" class="btn-action btn-edit" data-product-id="' + pid + '" title="Sửa">✎</button>' +
            '<button type="button" class="btn-action btn-delete" data-product-id="' + pid + '" title="Xóa">🗑</button>' +
            '</div></td>';
        tr.querySelector('.btn-edit').addEventListener('click', function () { openEditModal(product); });
        tr.querySelector('.btn-delete').addEventListener('click', function () { openDeleteModal(product); });
        return tr;
    }

    /**
     * Hiển thị phân trang: số trang + nút Trang trước / số trang / Trang sau
     */
    function renderPagination(totalItems, totalPages, page, perPage) {
        const infoEl = document.getElementById('paginationInfo');
        const listEl = document.getElementById('paginationList');
        if (!infoEl || !listEl) return;

        if (totalPages <= 0) {
            infoEl.textContent = 'Không có dữ liệu.';
            listEl.innerHTML = '';
            return;
        }

        const start = (page - 1) * perPage + 1;
        const end = Math.min(page * perPage, totalItems);
        infoEl.textContent = 'Hiển thị ' + start + '–' + end + ' / ' + totalItems + ' sản phẩm';

        listEl.innerHTML = '';

        const prevLi = document.createElement('li');
        prevLi.className = 'page-item' + (page <= 1 ? ' disabled' : '');
        prevLi.innerHTML = '<a class="page-link" href="#" data-page="prev" aria-label="Trang trước">‹</a>';
        if (page > 1) prevLi.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); goToPage(page - 1); });
        listEl.appendChild(prevLi);

        const maxVisible = 5;
        let from = Math.max(1, page - Math.floor(maxVisible / 2));
        let to = Math.min(totalPages, from + maxVisible - 1);
        if (to - from + 1 < maxVisible) from = Math.max(1, to - maxVisible + 1);

        if (from > 1) {
            const li = document.createElement('li');
            li.className = 'page-item';
            li.innerHTML = '<a class="page-link" href="#" data-page="1">1</a>';
            li.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); goToPage(1); });
            listEl.appendChild(li);
            if (from > 2) {
                const dot = document.createElement('li');
                dot.className = 'page-item disabled';
                dot.innerHTML = '<span class="page-link">…</span>';
                listEl.appendChild(dot);
            }
        }

        for (let i = from; i <= to; i++) {
            const li = document.createElement('li');
            li.className = 'page-item' + (i === page ? ' active' : '');
            li.innerHTML = '<a class="page-link" href="#" data-page="' + i + '">' + i + '</a>';
            if (i !== page) li.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); goToPage(i); });
            listEl.appendChild(li);
        }

        if (to < totalPages) {
            if (to < totalPages - 1) {
                const dot = document.createElement('li');
                dot.className = 'page-item disabled';
                dot.innerHTML = '<span class="page-link">…</span>';
                listEl.appendChild(dot);
            }
            const li = document.createElement('li');
            li.className = 'page-item';
            li.innerHTML = '<a class="page-link" href="#" data-page="' + totalPages + '">' + totalPages + '</a>';
            li.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); goToPage(totalPages); });
            listEl.appendChild(li);
        }

        const nextLi = document.createElement('li');
        nextLi.className = 'page-item' + (page >= totalPages ? ' disabled' : '');
        nextLi.innerHTML = '<a class="page-link" href="#" data-page="next" aria-label="Trang sau">›</a>';
        if (page < totalPages) nextLi.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); goToPage(page + 1); });
        listEl.appendChild(nextLi);
    }

    /**
     * Chuyển đến trang và render lại
     */
    function goToPage(page) {
        const full = getFilteredAndSortedProducts();
        const perPage = getPerPage();
        const totalPages = Math.max(1, Math.ceil(full.length / perPage));
        currentPage = Math.max(1, Math.min(page, totalPages));
        renderProducts();
    }

    /**
     * Hiển thị danh sách sản phẩm dạng bảng (đã lọc + sắp xếp + phân trang)
     */
    function renderProducts() {
        const full = getFilteredAndSortedProducts();
        const perPage = getPerPage();
        const totalPages = Math.max(1, Math.ceil(full.length / perPage));
        currentPage = Math.max(1, Math.min(currentPage, totalPages));

        const start = (currentPage - 1) * perPage;
        const products = full.slice(start, start + perPage);

        if (!productListEl) return;

        productListEl.innerHTML = '';

        if (full.length === 0) {
            if (tableWrapperEl) tableWrapperEl.classList.add('d-none');
            if (emptyStateEl) {
                emptyStateEl.classList.remove('d-none');
                emptyStateTextEl.textContent = allProducts.length === 0
                    ? 'Đang tải dữ liệu...'
                    : 'Không tìm thấy sản phẩm nào phù hợp.';
            }
            return;
        }

        if (emptyStateEl) emptyStateEl.classList.add('d-none');
        if (tableWrapperEl) tableWrapperEl.classList.remove('d-none');

        products.forEach(function (product) {
            productListEl.appendChild(createProductRow(product));
        });

        renderPagination(full.length, totalPages, currentPage, perPage);
    }

    /**
     * Gọi khi người dùng thay đổi ô tìm kiếm (onChanged)
     */
    function onSearchChanged() {
        currentPage = 1;
        renderProducts();
    }

    /**
     * Gọi khi thay đổi lựa chọn sắp xếp (dropdown)
     */
    function onSortChanged() {
        const select = document.getElementById('sortSelect');
        if (!select) return;
        const value = select.value;
        const parts = value ? value.split('-') : [];
        if (parts.length === 2) {
            currentSort = { sort: parts[0], dir: parts[1] };
            currentPage = 1;
            renderProducts();
        }
    }

    /**
     * Gọi khi thay đổi số sản phẩm mỗi trang (dropdown)
     */
    function onPerPageChanged() {
        currentPage = 1;
        renderProducts();
    }

    /** ID sản phẩm đang chờ xóa (sau khi xác nhận) */
    let deleteProductId = null;

    /**
     * Điền dropdown danh mục trong modal
     */
    function fillCategorySelect(selectedName) {
        const select = document.getElementById('productCategory');
        if (!select) return;
        select.innerHTML = '';
        const categories = getUniqueCategories();
        if (categories.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'Chưa có danh mục';
            select.appendChild(opt);
            return;
        }
        categories.forEach(function (c) {
            const opt = document.createElement('option');
            opt.value = c.name;
            opt.textContent = c.name;
            if (selectedName && c.name === selectedName) opt.selected = true;
            select.appendChild(opt);
        });
    }

    /**
     * Mở modal Thêm sản phẩm
     */
    function openAddModal() {
        document.getElementById('modalProductLabel').textContent = 'Thêm sản phẩm';
        document.getElementById('productId').value = '';
        document.getElementById('productTitle').value = '';
        document.getElementById('productSlug').value = '';
        document.getElementById('productPrice').value = '';
        document.getElementById('productDescription').value = '';
        document.getElementById('productImage').value = '';
        fillCategorySelect(null);
        const modalEl = document.getElementById('modalProduct');
        if (modalEl && typeof bootstrap !== 'undefined') {
            bootstrap.Modal.getOrCreateInstance(modalEl).show();
        }
    }

    /**
     * Mở modal Sửa sản phẩm
     */
    function openEditModal(product) {
        document.getElementById('modalProductLabel').textContent = 'Sửa sản phẩm';
        document.getElementById('productId').value = product.id;
        document.getElementById('productTitle').value = product.title || '';
        document.getElementById('productSlug').value = product.slug || '';
        document.getElementById('productPrice').value = product.price ?? '';
        document.getElementById('productDescription').value = product.description || '';
        document.getElementById('productImage').value = (product.images && product.images[0]) || '';
        fillCategorySelect(product.category && product.category.name ? product.category.name : null);
        const modalEl = document.getElementById('modalProduct');
        if (modalEl && typeof bootstrap !== 'undefined') {
            bootstrap.Modal.getOrCreateInstance(modalEl).show();
        }
    }

    /**
     * Lưu sản phẩm (Thêm mới hoặc Cập nhật)
     */
    function saveProduct() {
        const idEl = document.getElementById('productId');
        const title = (document.getElementById('productTitle') && document.getElementById('productTitle').value) || '';
        const slug = (document.getElementById('productSlug') && document.getElementById('productSlug').value) || title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        const price = parseInt(document.getElementById('productPrice') && document.getElementById('productPrice').value, 10) || 0;
        const description = (document.getElementById('productDescription') && document.getElementById('productDescription').value) || '';
        const imageUrl = (document.getElementById('productImage') && document.getElementById('productImage').value) || '';
        const categoryName = (document.getElementById('productCategory') && document.getElementById('productCategory').value) || '';

        if (!title.trim()) {
            alert('Vui lòng nhập tên sản phẩm.');
            return;
        }

        const categoryObj = allProducts.find(function (p) { return p.category && p.category.name === categoryName; });
        const category = categoryObj && categoryObj.category ? categoryObj.category : { id: 1, name: categoryName || 'Clothes', slug: categoryName ? categoryName.toLowerCase().replace(/\s+/g, '-') : 'clothes', image: '', creationAt: new Date().toISOString(), updatedAt: new Date().toISOString() };

        const productId = idEl && idEl.value ? idEl.value.trim() : '';
        const now = new Date().toISOString();

        if (productId) {
            const idx = allProducts.findIndex(function (p) { return String(p.id) === productId; });
            if (idx !== -1) {
                allProducts[idx] = Object.assign({}, allProducts[idx], {
                    title: title.trim(),
                    slug: slug.trim() || allProducts[idx].slug,
                    price: price,
                    description: description.trim(),
                    category: category,
                    images: imageUrl ? [imageUrl] : (allProducts[idx].images || []),
                    updatedAt: now
                });
                setStatus('Đã cập nhật sản phẩm.', 'success');
            }
        } else {
            const maxId = allProducts.length ? Math.max.apply(null, allProducts.map(function (p) { return parseInt(p.id, 10) || 0; })) : 0;
            allProducts.push({
                id: maxId + 1,
                title: title.trim(),
                slug: slug.trim() || title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
                price: price,
                description: description.trim(),
                category: category,
                images: imageUrl ? [imageUrl] : ['https://placehold.co/600x400?text=No+Image'],
                creationAt: now,
                updatedAt: now
            });
            setStatus('Đã thêm sản phẩm mới.', 'success');
        }

        const modalEl = document.getElementById('modalProduct');
        if (modalEl && typeof bootstrap !== 'undefined') bootstrap.Modal.getInstance(modalEl).hide();
        currentPage = 1;
        renderProducts();
    }

    /**
     * Mở modal xác nhận xóa
     */
    function openDeleteModal(product) {
        deleteProductId = product.id;
        const nameEl = document.getElementById('deleteProductName');
        if (nameEl) nameEl.textContent = '"' + (product.title || '') + '"';
        const modalEl = document.getElementById('modalDelete');
        if (modalEl && typeof bootstrap !== 'undefined') bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }

    /**
     * Xác nhận xóa sản phẩm
     */
    function confirmDelete() {
        if (deleteProductId == null) return;
        const id = deleteProductId;
        deleteProductId = null;
        const idx = allProducts.findIndex(function (p) { return p.id === id || String(p.id) === String(id); });
        if (idx !== -1) {
            allProducts.splice(idx, 1);
            setStatus('Đã xóa sản phẩm.', 'success');
        }
        const modalEl = document.getElementById('modalDelete');
        if (modalEl && typeof bootstrap !== 'undefined') bootstrap.Modal.getInstance(modalEl).hide();
        renderProducts();
    }

    /**
     * Tự load dữ liệu khi trang đã sẵn sàng
     */
    async function init() {
        setStatus('Đang tải dữ liệu...');

        try {
            allProducts = await loadData();
            renderProducts();
            setStatus('Đã tải ' + allProducts.length + ' sản phẩm.', 'success');

            if (searchInputEl) {
                searchInputEl.addEventListener('input', onSearchChanged);
                searchInputEl.addEventListener('change', onSearchChanged);
            }
            const sortSelect = document.getElementById('sortSelect');
            if (sortSelect) sortSelect.addEventListener('change', onSortChanged);
            const perPageSelect = document.getElementById('perPageSelect');
            if (perPageSelect) perPageSelect.addEventListener('change', onPerPageChanged);

            const btnAdd = document.getElementById('btnAddProduct');
            if (btnAdd) btnAdd.addEventListener('click', openAddModal);
            const btnSave = document.getElementById('btnSaveProduct');
            if (btnSave) btnSave.addEventListener('click', saveProduct);
            const btnConfirmDelete = document.getElementById('btnConfirmDelete');
            if (btnConfirmDelete) btnConfirmDelete.addEventListener('click', confirmDelete);
        } catch (err) {
            setStatus(err.message || 'Có lỗi xảy ra.', 'error');
            if (emptyStateEl) {
                emptyStateEl.classList.remove('d-none');
                emptyStateTextEl.textContent = 'Lỗi: ' + (err.message || 'Không tải được dữ liệu.');
            }
            if (tableWrapperEl) tableWrapperEl.classList.add('d-none');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
