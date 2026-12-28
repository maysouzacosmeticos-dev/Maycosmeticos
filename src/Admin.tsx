import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, doc, getDoc, writeBatch } from 'firebase/firestore';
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
import { LayoutDashboard, Users, Package, PackageSearch, Settings, LogOut, Tag } from 'lucide-react';

export default function Admin() {
  const navigate = useNavigate();
  const [productsList, setProductsList] = useState<Product[]>([]);
  const [visitsCount, setVisitsCount] = useState<number>(0);
  const [sales, setSales] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'vendas' | 'crm' | 'produtos' | 'cupons' | 'configuracoes'>('dashboard');

  const fetchVisits = async () => {
    try {
      const docSnap = await getDoc(doc(db, 'analytics', 'visits'));
      if (docSnap.exists()) setVisitsCount(docSnap.data().count || 0);
    } catch {
      // Silencioso
    }
  };

  const fetchSalesAndSettings = async () => {
    try {
      const [salesSnap, custSnap] = await Promise.all([
        getDocs(collection(db, 'sales')),
        getDocs(collection(db, 'customers'))
      ]);
      const salesData: any[] = [];
      salesSnap.forEach((d) => salesData.push({ id: d.id, ...d.data() }));
      setSales(salesData.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));

      const custData: any[] = [];
      custSnap.forEach((d) => custData.push({ id: d.id, ...d.data() }));
      setCustomers(custData.sort((a, b) => (b.totalGasto || 0) - (a.totalGasto || 0)));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchProducts = async () => {
    try {
      const querySnapshot = await getDocs(collection(db, 'products'));
      const items: Product[] = [];
      querySnapshot.forEach((d) => items.push({ id: d.id, ...d.data() } as Product));
      setProductsList(items);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchVisits();
    fetchSalesAndSettings();
  }, []);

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
        fetchProducts();
      } catch {
        alert('Erro na migração.');
      }
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f5f7fa', fontFamily: 'var(--font-body)' }}>
      {/* Sidebar Nav (Desktop) */}
      <aside className="admin-sidebar" style={{ width: '250px', background: '#fff', borderRight: '1px solid #e5e7eb', display: 'flex', flexDirection: 'column', padding: '20px 0', position: 'fixed', height: '100vh', overflowY: 'auto' }}>
        <h1 style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-espresso)', textAlign: 'center', margin: '0 0 28px 0', fontSize: '1.5rem' }}>MAY CRM</h1>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', padding: '0 15px', flex: 1 }}>
          <NavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard size={20} />} label="Dashboard" />
          <NavButton active={activeTab === 'vendas'} onClick={() => setActiveTab('vendas')} icon={<Package size={20} />} label="Vendas" />
          <NavButton active={activeTab === 'crm'} onClick={() => setActiveTab('crm')} icon={<Users size={20} />} label="Clientes" />
          <NavButton active={activeTab === 'produtos'} onClick={() => setActiveTab('produtos')} icon={<PackageSearch size={20} />} label="Estoque" />
          <NavButton active={activeTab === 'cupons'} onClick={() => setActiveTab('cupons')} icon={<Tag size={20} />} label="Cupons" />
          <NavButton active={activeTab === 'configuracoes'} onClick={() => setActiveTab('configuracoes')} icon={<Settings size={20} />} label="Configurações" />
        </div>

        <div style={{ padding: '0 15px' }}>
          <button onClick={handleLogout} style={{ width: '100%', padding: '12px', background: '#fef2f2', color: '#b91c1c', border: 'none', borderRadius: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'center', fontWeight: 'bold' }}>
            <LogOut size={18} /> Sair do Sistema
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="admin-content" style={{ flex: 1, marginLeft: '250px', padding: '30px', paddingBottom: '100px', maxWidth: '1080px' }}>
        {activeTab === 'dashboard' && <AdminDashboard sales={sales} customers={customers} productsList={productsList} visitsCount={visitsCount} />}
        {activeTab === 'vendas' && <AdminSales sales={sales} productsList={productsList} onUpdate={fetchSalesAndSettings} />}
        {activeTab === 'crm' && <AdminCRM customers={customers} sales={sales} onUpdate={fetchSalesAndSettings} />}
        {activeTab === 'produtos' && <AdminProducts productsList={productsList} onUpdate={() => { fetchProducts(); fetchSalesAndSettings(); }} migrateLocalProducts={migrateLocalProducts} />}
        {activeTab === 'cupons' && <AdminCoupons />}
        {activeTab === 'configuracoes' && <AdminSettings />}
      </main>

      <BottomNav />

      {/* Mobile Top Nav */}
      <div className="mobile-admin-nav">
        <MobileNavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard size={17} />} label="Dashboard" />
        <MobileNavButton active={activeTab === 'vendas'} onClick={() => setActiveTab('vendas')} icon={<Package size={17} />} label="Vendas" />
        <MobileNavButton active={activeTab === 'crm'} onClick={() => setActiveTab('crm')} icon={<Users size={17} />} label="Clientes" />
        <MobileNavButton active={activeTab === 'produtos'} onClick={() => setActiveTab('produtos')} icon={<PackageSearch size={17} />} label="Estoque" />
        <MobileNavButton active={activeTab === 'cupons'} onClick={() => setActiveTab('cupons')} icon={<Tag size={17} />} label="Cupons" />
        <MobileNavButton active={activeTab === 'configuracoes'} onClick={() => setActiveTab('configuracoes')} icon={<Settings size={17} />} label="Config" />
      </div>
    </div>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} style={{ width: '100%', padding: '12px 15px', display: 'flex', alignItems: 'center', gap: '12px', background: active ? 'var(--color-espresso)' : 'transparent', color: active ? 'white' : '#555', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.96rem', transition: 'all 0.2s', textAlign: 'left' }}>
      {icon} {label}
    </button>
  );
}

function MobileNavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '5px', background: active ? 'var(--color-espresso)' : '#f0f0f0', color: active ? 'white' : '#555', border: 'none', borderRadius: '20px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.84rem', flexShrink: 0 }}>
      {icon} {label}
    </button>
  );
}
