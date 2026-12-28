import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, writeBatch, onSnapshot } from 'firebase/firestore';
import { db, auth } from './firebase';
import { BottomNav } from './components/BottomNav';
import { signOut } from 'firebase/auth';
import type { Product } from './data/products';
import { products as localProducts } from './data/products';

import { AdminDashboard } from './components/admin/AdminDashboard';
import { AdminSales } from './components/admin/AdminSales';
import { AdminCRM } from './components/admin/AdminCRM';
import { AdminProducts } from './components/admin/AdminProducts';
import { AdminCoupons } from './components/admin/AdminCoupons';
import { AdminSettings } from './components/admin/AdminSettings';
import { LayoutDashboard, Users, Package, PackageSearch, Settings, LogOut, Tag, Store } from 'lucide-react';

export default function Admin() {
  const navigate = useNavigate();
  const [productsList, setProductsList] = useState<Product[]>([]);
  const [visitsCount, setVisitsCount] = useState<number>(0);
  const [sales, setSales] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'vendas' | 'crm' | 'produtos' | 'cupons' | 'configuracoes'>('dashboard');

  // Sincronização em tempo real (Loja Física PDV + Loja Online)
  useEffect(() => {
    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      const items: Product[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() } as Product));
      setProductsList(items);
    });

    const unsubSales = onSnapshot(collection(db, 'sales'), (snap) => {
      const salesData: any[] = [];
      snap.forEach((d) => salesData.push({ id: d.id, ...d.data() }));
      setSales(salesData.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    });

    const unsubCustomers = onSnapshot(collection(db, 'customers'), (snap) => {
      const custData: any[] = [];
      snap.forEach((d) => custData.push({ id: d.id, ...d.data() }));
      setCustomers(custData.sort((a, b) => (b.totalGasto || 0) - (a.totalGasto || 0)));
    });

    const unsubVisits = onSnapshot(doc(db, 'analytics', 'visits'), (d) => {
      if (d.exists()) setVisitsCount(d.data().count || 0);
    });

    return () => {
      unsubProducts();
      unsubSales();
      unsubCustomers();
      unsubVisits();
    };
  }, []);

  const noopRefresh = () => {};

  const handleLogout = async () => {
    await signOut(auth);
    navigate('/login', { replace: true });
  };

  const migrateLocalProducts = async () => {
    if (window.confirm('Isso vai copiar todos os 38 produtos locais para o banco de dados. Continuar?')) {
      try {
        const batch = writeBatch(db);
        for (const p of localProducts) {
          const ref = doc(collection(db, 'products'));
          batch.set(ref, {
            name: p.name,
            price: p.price,
            image: p.image,
            description: p.description,
            stock: 10
          });
        }
        await batch.commit();
        alert('Migração concluída!');
      } catch {
        alert('Erro na migração.');
      }
    }
  };

  return (
    <div className="admin-shell">
      {/* Sidebar Desktop */}
      <aside className="admin-sidebar">
        <div className="admin-brand" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img
            src="/logo.jpeg"
            alt="May Cosméticos"
            style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--accent-bronze-light)', flexShrink: 0 }}
          />
          <div>
            <div className="admin-brand-title" style={{ fontSize: '1.25rem' }}>May Cosméticos</div>
            <div className="admin-brand-sub">
              <span className="live-dot" /> Física + Online
            </div>
          </div>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
          <button className={`admin-nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <LayoutDashboard size={18} strokeWidth={1.75} /> Visão Geral
          </button>
          <button className={`admin-nav-btn ${activeTab === 'vendas' ? 'active' : ''}`} onClick={() => setActiveTab('vendas')}>
            <Package size={18} strokeWidth={1.75} /> Pedidos &amp; Vendas
          </button>
          <button className={`admin-nav-btn ${activeTab === 'crm' ? 'active' : ''}`} onClick={() => setActiveTab('crm')}>
            <Users size={18} strokeWidth={1.75} /> Clientes &amp; Crediário
          </button>
          <button className={`admin-nav-btn ${activeTab === 'produtos' ? 'active' : ''}`} onClick={() => setActiveTab('produtos')}>
            <PackageSearch size={18} strokeWidth={1.75} /> Estoque
          </button>
          <button className={`admin-nav-btn ${activeTab === 'cupons' ? 'active' : ''}`} onClick={() => setActiveTab('cupons')}>
            <Tag size={18} strokeWidth={1.75} /> Cupons
          </button>
          <button className={`admin-nav-btn ${activeTab === 'configuracoes' ? 'active' : ''}`} onClick={() => setActiveTab('configuracoes')}>
            <Settings size={18} strokeWidth={1.75} /> Configurações
          </button>

          <div style={{ margin: '12px 0', borderTop: '1px solid var(--admin-border)' }} />

          <button className="admin-nav-btn" onClick={() => navigate('/pdv')}>
            <Store size={18} strokeWidth={1.75} /> Abrir Caixa (PDV)
          </button>
        </nav>

        <button
          onClick={handleLogout}
          style={{
            width: '100%',
            height: '38px',
            background: '#fef2f2',
            color: '#b91c1c',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            justifyContent: 'center',
            fontWeight: 600,
            fontSize: '0.84rem'
          }}
        >
          <LogOut size={16} /> Sair
        </button>
      </aside>

      {/* Main Content */}
      <main className="admin-content">
        {activeTab === 'dashboard' && (
          <AdminDashboard sales={sales} customers={customers} productsList={productsList} visitsCount={visitsCount} />
        )}
        {activeTab === 'vendas' && (
          <AdminSales sales={sales} productsList={productsList} onUpdate={noopRefresh} />
        )}
        {activeTab === 'crm' && (
          <AdminCRM customers={customers} sales={sales} onUpdate={noopRefresh} />
        )}
        {activeTab === 'produtos' && (
          <AdminProducts productsList={productsList} onUpdate={noopRefresh} migrateLocalProducts={migrateLocalProducts} />
        )}
        {activeTab === 'cupons' && <AdminCoupons />}
        {activeTab === 'configuracoes' && <AdminSettings />}
      </main>

      <BottomNav />

      {/* Mobile Top Nav */}
      <div className="mobile-admin-nav">
        <MobileNavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard size={15} />} label="Resumo" />
        <MobileNavButton active={activeTab === 'vendas'} onClick={() => setActiveTab('vendas')} icon={<Package size={15} />} label="Vendas" />
        <MobileNavButton active={activeTab === 'crm'} onClick={() => setActiveTab('crm')} icon={<Users size={15} />} label="Clientes" />
        <MobileNavButton active={activeTab === 'produtos'} onClick={() => setActiveTab('produtos')} icon={<PackageSearch size={15} />} label="Estoque" />
        <MobileNavButton active={activeTab === 'cupons'} onClick={() => setActiveTab('cupons')} icon={<Tag size={15} />} label="Cupons" />
        <MobileNavButton active={activeTab === 'configuracoes'} onClick={() => setActiveTab('configuracoes')} icon={<Settings size={15} />} label="Config" />
      </div>
    </div>
  );
}

function MobileNavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      style={{
        height: '34px',
        padding: '0 12px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        background: active ? 'linear-gradient(135deg, #e4c39b 0%, #c69a67 100%)' : 'rgba(255, 255, 255, 0.08)',
        color: active ? '#1a1312' : 'rgba(250, 247, 245, 0.8)',
        border: 'none',
        borderRadius: '8px',
        cursor: 'pointer',
        fontWeight: active ? 700 : 500,
        fontSize: '0.8rem',
        flexShrink: 0
      }}
    >
      {icon} {label}
    </button>
  );
}
