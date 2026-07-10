/**
 * 豆法星球 核心数据层
 * 统一 ID 系统 + Relations 关系表 + 跨星球数据访问
 * 
 * 用法：在页面中 <script src="../scripts/doufa-core.js"></script>
 */

window.Doufa = window.Doufa || {};

// ===== 配置 =====
Doufa.STORAGE_KEY = 'doufa_data';

// ===== 实体类型定义 =====
Doufa.TYPES = {
  case:     { key: 'cases',     name: '案件',    icon: '⚖️' },
  statute:  { key: 'statutes',  name: '法规',    icon: '📜' },
  note:     { key: 'notes',     name: '笔记',    icon: '📝' },
  template: { key: 'templates', name: '模板',    icon: '📋' },
  client:   { key: 'clients',   name: '客户',    icon: '👤' },
  file:     { key: 'files',     name: '文件',    icon: '📄' },
  calendar: { key: 'calendar',  name: '日程',    icon: '📅' },
};

// ===== 关系类型 =====
Doufa.RELATIONS = {
  CITES:       { type: 'cites',       label: '引用',     bidirectional: true },
  ATTACHED_TO: { type: 'attached_to', label: '附属',     bidirectional: false },
  RELATED_TO:  { type: 'related_to',  label: '关联',     bidirectional: true },
  CONTAINS:    { type: 'contains',    label: '包含',     bidirectional: false },
  BELONGS_TO:  { type: 'belongs_to',  label: '属于',     bidirectional: true },
};

// ===== ID 生成 =====
let _idCounter = Date.now();
Doufa.genId = function(type) {
  _idCounter++;
  return type + '_' + _idCounter.toString(36);
};

// ===== 数据读写 =====
Doufa.loadData = function() {
  try {
    const r = localStorage.getItem(Doufa.STORAGE_KEY);
    if (r) {
      const data = JSON.parse(r);
      // 确保 relations 数组存在
      if (!data.relations) data.relations = [];
      // 确保新类型的数组存在
      if (!data.clients) data.clients = [];
      if (!data.files) data.files = [];
      return data;
    }
  } catch(e) {
    console.warn('Doufa: 数据加载失败，使用默认数据', e);
  }
  return Doufa.initData();
};

Doufa.initData = function() {
  return {
    notes: [],
    statutes: [],
    cases: [],
    templates: [],
    calendar: [],
    clients: [],
    files: [],
    relations: [],
    _version: 2,
  };
};

Doufa.saveData = function(data) {
  try {
    localStorage.setItem(Doufa.STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch(e) {
    console.error('Doufa: 保存失败', e);
    return false;
  }
};

// ===== 快捷 CRUD =====
Doufa.getAll = function(type) {
  // type 可以是 'case' 或 'cases'（兼容旧数据）
  const t = Doufa.TYPES[type];
  if (!t) return [];
  const data = Doufa.loadData();
  return data[t.key] || [];
};

Doufa.getById = function(type, id) {
  return Doufa.getAll(type).find(item => item.id === id) || null;
};

Doufa.create = function(type, fields) {
  const t = Doufa.TYPES[type];
  if (!t) return null;
  const data = Doufa.loadData();
  const item = {
    id: Doufa.genId(type),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...fields,
  };
  data[t.key] = data[t.key] || [];
  data[t.key].unshift(item);
  Doufa.saveData(data);
  return item;
};

Doufa.update = function(type, id, fields) {
  const t = Doufa.TYPES[type];
  if (!t) return null;
  const data = Doufa.loadData();
  const arr = data[t.key] || [];
  const idx = arr.findIndex(item => item.id === id);
  if (idx < 0) return null;
  arr[idx] = { ...arr[idx], ...fields, updatedAt: new Date().toISOString() };
  Doufa.saveData(data);
  return arr[idx];
};

Doufa.delete = function(type, id) {
  const t = Doufa.TYPES[type];
  if (!t) return false;
  const data = Doufa.loadData();
  data[t.key] = (data[t.key] || []).filter(item => item.id !== id);
  // 同时删除相关的关系
  data.relations = (data.relations || []).filter(r =>
    !(r.fromType === type && r.fromId === id) &&
    !(r.toType === type && r.toId === id)
  );
  Doufa.saveData(data);
  return true;
};

// ===== 关联管理 =====
Doufa.addRelation = function(fromType, fromId, toType, toId, relType, note) {
  const data = Doufa.loadData();
  // 防止重复
  const exists = (data.relations || []).some(r =>
    r.fromType === fromType && r.fromId === fromId &&
    r.toType === toType && r.toId === toId &&
    r.relation === relType
  );
  if (exists) return null;
  
  const rel = {
    id: Doufa.genId('rel'),
    fromType, fromId, toType, toId,
    relation: relType,
    note: note || '',
    createdAt: new Date().toISOString(),
  };
  data.relations = data.relations || [];
  data.relations.push(rel);
  Doufa.saveData(data);
  return rel;
};

Doufa.removeRelation = function(relId) {
  const data = Doufa.loadData();
  data.relations = (data.relations || []).filter(r => r.id !== relId);
  Doufa.saveData(data);
};

/**
 * 获取某个实体的所有关联
 * @param {string} type - 实体类型
 * @param {string} id - 实体 ID
 * @param {boolean} grouped - 是否按类型分组
 * @returns {Array|Object}
 */
Doufa.getRelations = function(type, id, grouped) {
  const data = Doufa.loadData();
  if (!data.relations) return [];

  // 找出所有涉及该实体的关系（双向）
  const rels = data.relations.filter(r =>
    (r.fromType === type && r.fromId === id) ||
    (r.toType === type && r.toId === id)
  );

  if (!grouped) return rels;

  // 按目标类型分组，并解析实体详情
  const groupedRels = {};
  rels.forEach(r => {
    // 判断对面类型和 ID
    const targetType = (r.fromType === type && r.fromId === id) ? r.toType : r.fromType;
    const targetId = (r.fromType === type && r.fromId === id) ? r.toId : r.fromId;
    const dir = (r.fromType === type && r.fromId === id) ? 'out' : 'in';
    
    if (!groupedRels[targetType]) groupedRels[targetType] = [];
    const entity = Doufa.getById(targetType, targetId);
    groupedRels[targetType].push({
      relId: r.id,
      entity,
      targetType,
      targetId,
      direction: dir,
      relation: r.relation,
      note: r.note,
    });
  });
  return groupedRels;
};

/**
 * 获取关联摘要（用于显示在列表/详情页）
 */
Doufa.getRelationSummary = function(type, id) {
  const grouped = Doufa.getRelations(type, id, true);
  const summary = {};
  Object.keys(grouped).forEach(t => {
    const info = Doufa.TYPES[t];
    if (info) {
      summary[t] = {
        label: info.name,
        icon: info.icon,
        count: grouped[t].length,
      };
    }
  });
  return summary;
};

// ===== 跨星球搜索 =====
Doufa.search = function(query) {
  if (!query || !query.trim()) return {};
  const q = query.toLowerCase().trim();
  const data = Doufa.loadData();
  const results = {};

  // 定义每个类型的搜索字段
  const SEARCH_FIELDS = {
    cases:     ['title', 'caseNo', 'party1', 'party2', 'court', 'note', 'cause'],
    statutes:  ['name', 'promulgator', 'pubNo', 'category', 'note'],
    notes:     ['title', 'content', 'tags'],
    templates: ['name', 'category', 'content'],
    clients:   ['name', 'company', 'phone', 'note'],
    files:     ['name', 'note', 'category'],
    calendar:  ['title', 'note', 'location'],
  };

  Object.entries(SEARCH_FIELDS).forEach(([key, fields]) => {
    const items = data[key] || [];
    const matched = items.filter(item => {
      return fields.some(f => {
        const val = item[f];
        if (!val) return false;
        if (Array.isArray(val)) return val.some(v => String(v).toLowerCase().includes(q));
        return String(val).toLowerCase().includes(q);
      });
    });
    if (matched.length > 0) {
      const typeInfo = Object.values(Doufa.TYPES).find(t => t.key === key);
      results[key] = {
        typeLabel: typeInfo ? typeInfo.name : key,
        icon: typeInfo ? typeInfo.icon : '',
        items: matched,
      };
    }
  });

  return results;
};

// ===== 数据迁移（兼容旧版本） =====
Doufa.migrate = function() {
  const data = Doufa.loadData();
  if (data._version >= 2) return;
  
  // v1 → v2: 保证每个条目都有 id
  ['notes', 'statutes', 'cases', 'templates', 'calendar'].forEach(key => {
    (data[key] || []).forEach((item, idx) => {
      if (!item.id) {
        item.id = Doufa.genId(key.slice(0, -1));
      }
    });
  });
  if (!data.relations) data.relations = [];
  if (!data.clients) data.clients = [];
  if (!data.files) data.files = [];
  data._version = 2;
  Doufa.saveData(data);
};

// ===== 初始化 =====
Doufa.init = function() {
  Doufa.migrate();
};

// ===== 工具 =====
Doufa.esc = function(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
};

Doufa.dateStr = function(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('zh-CN');
};

Doufa.timeStr = function(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleString('zh-CN');
};
