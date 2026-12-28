import { TrendingUp, ShoppingBag, AlertCircle, DollarSign, Activity, Eye, Award, PackageX, Store, Globe } from 'lucide-react';
import { useState, useMemo } from 'react';
import type { Product } from '../../data/products';

interface Props {
  sales: any[];
  customers: any[];
  productsList?: Product[];
  visitsCount: number;
}

export function AdminDashboard({ sales, customers, productsList = [], visitsCount }: Props) {
  const [period, setPeriod] = useState<'hoje' | '7dias' | '15dias' | 'mes' | 'tudo'>('hoje');

  const metrics = useMemo(() => {
    const filterDate = new Date();
    if (period === '7dias') filterDate.setDate(filterDate.getDate() - 7);
    if (period === '15dias') filterDate.setDate(filterDate.getDate() - 15);
    if (period === 'mes') filterDate.setDate(1);
    filterDate.setHours(0, 0, 0, 0);

    const todayStr = new Date().toLocaleDateString('pt-BR');

    const filteredSales = sales.filter((s) => {
      if (period === 'tudo') return true;
      if (period === 'hoje') return new Date(s.date).toLocaleDateString('pt-BR') === todayStr;
      return new Date(s.date) >= filterDate;
    });

    const faturamentoCartao = filteredSales
      .filter((s) => s.method === 'Cartão' || s.method === 'InfinitePay' || s.method === 'Online')
      .reduce((a, b) => a + (b.amountPaid || b.total || 0), 0);

    const faturamentoPix = filteredSales
      .filter((s) => s.method === 'Pix')
      .reduce((a, b) => a + (b.amountPaid || b.total || 0), 0);

    const faturamentoDinheiro = filteredSales
      .filter((s) => s.method === 'Dinheiro')
      .reduce((a, b) => a + (b.amountPaid || b.total || 0), 0);

    const totalFaturamento = faturamentoCartao + faturamentoPix + faturamentoDinheiro;

    const completedSales = filteredSales.filter((s) => s.status !== 'pendente' && s.status !== 'cancelado');

    const pdvRevenue = completedSales
      .filter((s) => s.source === 'PDV')
      .reduce((a, b) => a + (b.amountPaid || b.total || 0), 0);

    const onlineRevenue = completedSales
      .filter((s) => s.source !== 'PDV')
      .reduce((a, b) => a + (b.amountPaid || b.total || 0), 0);

    let totalCost = 0;
    const productStats = new Map<string, { name: string; qty: number; revenue: number }>();

    completedSales.forEach((sale) => {
      if (Array.isArray(sale.items)) {
        sale.items.forEach((item: any) => {
          totalCost += (Number(item.cost) || 0) * (Number(item.quantity) || 0);
          const key = item.id || item.name;
          const prev = productStats.get(key) || { name: item.name || 'Produto', qty: 0, revenue: 0 };
          prev.qty += Number(item.quantity) || 0;
          prev.revenue += (Number(item.price) || 0) * (Number(item.quantity) || 0);
          productStats.set(key, prev);
        });
      }
    });

    const actualFaturamentoCompleted = completedSales.reduce((a, b) => a + (b.amountPaid || b.total || 0), 0);
    const liquidProfit = actualFaturamentoCompleted - totalCost;
    const ticketMedio = completedSales.length > 0 ? actualFaturamentoCompleted / completedSales.length : 0;

    const topProducts = Array.from(productStats.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const pedidosPendentes = sales.filter((s) => s.status === 'pendente').length;
    const totalInadimplente = customers.reduce((acc, c) => acc + (c.totalDivida || 0), 0);
    const onlineSalesCount = sales.filter((s) => s.source === 'Online').length;
    const conversionRate = visitsCount > 0 ? (onlineSalesCount / visitsCount) * 100 : 0;
    const lowStockProducts = productsList.filter((p) => p.stock !== undefined && p.stock <= 3);

    return {
      faturamentoCartao,
      faturamentoPix,
      faturamentoDinheiro,
      totalFaturamento,
      totalCost,
      liquidProfit,
      ticketMedio,
      pdvRevenue,
      onlineRevenue,
      topProducts,
      pedidosPendentes,
      totalInadimplente,
      conversionRate,
      lowStockProducts
    };
  }, [sales, customers, productsList, period, visitsCount]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header SaaS limpo */}
      <div className="admin-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="admin-page-title">Visão Geral</h2>
          <p style={{ margin: '2px 0 0', fontSize: '0.84rem', color: 'var(--admin-muted)' }}>
            Desempenho consolidado da loja física e do e-commerce em tempo real.
          </p>
        </div>

        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as typeof period)}
          className="admin-input"
          style={{ width: 'auto', minWidth: '170px', fontWeight: 600 }}
        >
          <option value="hoje">Hoje</option>
          <option value="7dias">Últimos 7 dias</option>
          <option value="15dias">Últimos 15 dias</option>
          <option value="mes">Este mês</option>
          <option value="tudo">Todo o período</option>
        </select>
      </div>

      {/* KPIs principais */}
      <div className="admin-kpi-grid">
        <KpiCard label="Faturamento bruto" value={`R$ ${metrics.totalFaturamento.toFixed(2)}`} icon={<TrendingUp size={16} />} />
        <KpiCard label="Lucro líquido" value={`R$ ${metrics.liquidProfit.toFixed(2)}`} icon={<Activity size={16} />} accent="#15803d" />
        <KpiCard label="Custo de mercadoria" value={`R$ ${metrics.totalCost.toFixed(2)}`} icon={<DollarSign size={16} />} />
        <KpiCard label="Ticket médio" value={`R$ ${metrics.ticketMedio.toFixed(2)}`} icon={<Award size={16} />} />
        <KpiCard label="Visitas na vitrine" value={`${visitsCount}`} sub={`${metrics.conversionRate.toFixed(1)}% conversão online`} icon={<Eye size={16} />} />
        <KpiCard label="Pedidos pendentes" value={`${metrics.pedidosPendentes}`} icon={<ShoppingBag size={16} />} accent={metrics.pedidosPendentes > 0 ? '#b45309' : undefined} />
        <KpiCard label="A receber (crediário)" value={`R$ ${metrics.totalInadimplente.toFixed(2)}`} icon={<AlertCircle size={16} />} accent={metrics.totalInadimplente > 0 ? '#b91c1c' : undefined} />
      </div>

      {/* Canais + Formas de Pagamento */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        <div className="admin-card">
          <h3 style={{ margin: '0 0 14px', fontSize: '0.95rem', fontWeight: 600 }}>Faturamento por canal</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--admin-muted)', fontWeight: 600 }}>
                <Store size={15} /> Loja Física (PDV)
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '6px' }} className="tabular-nums">
                R$ {metrics.pdvRevenue.toFixed(2)}
              </div>
            </div>
            <div style={{ padding: '14px', borderRadius: '10px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--admin-muted)', fontWeight: 600 }}>
                <Globe size={15} /> Loja Online
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '6px' }} className="tabular-nums">
                R$ {metrics.onlineRevenue.toFixed(2)}
              </div>
            </div>
          </div>
        </div>

        <div className="admin-card">
          <h3 style={{ margin: '0 0 14px', fontSize: '0.95rem', fontWeight: 600 }}>Detalhamento do caixa</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
            <CashPill label="Cartão / Link" value={metrics.faturamentoCartao} />
            <CashPill label="Pix" value={metrics.faturamentoPix} />
            <CashPill label="Dinheiro" value={metrics.faturamentoDinheiro} />
          </div>
        </div>
      </div>

      {/* Curva ABC + Estoque Crítico */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        <div className="admin-card">
          <h3 style={{ margin: '0 0 14px', fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Award size={16} /> Top 5 mais vendidos (Curva ABC)
          </h3>
          {metrics.topProducts.length === 0 ? (
            <p style={{ color: 'var(--admin-muted)', fontSize: '0.86rem' }}>Sem vendas concluídas neste período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {metrics.topProducts.map((p, i) => (
                <div key={p.name + i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 12px', background: 'var(--admin-bg)', borderRadius: '8px' }} className="tabular-nums">
                  <span style={{ fontSize: '0.84rem', fontWeight: 500 }}>
                    <span style={{ color: 'var(--admin-muted)', marginRight: '6px' }}>#{i + 1}</span>
                    {p.name} <span style={{ color: 'var(--admin-muted)' }}>({p.qty}x)</span>
                  </span>
                  <strong style={{ fontSize: '0.86rem' }}>R$ {p.revenue.toFixed(2)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-card">
          <h3 style={{ margin: '0 0 14px', fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px', color: metrics.lowStockProducts.length > 0 ? '#991b1b' : 'var(--admin-ink)' }}>
            <PackageX size={16} /> Estoque crítico ({metrics.lowStockProducts.length})
          </h3>
          {metrics.lowStockProducts.length === 0 ? (
            <p style={{ color: '#15803d', fontSize: '0.86rem', fontWeight: 500 }}>Nenhum produto com estoque crítico.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
              {metrics.lowStockProducts.slice(0, 8).map((p) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: '#fef2f2', border: '1px solid #fee2e2', borderRadius: '8px', fontSize: '0.84rem' }} className="tabular-nums">
                  <span style={{ fontWeight: 500 }}>{p.name}</span>
                  <strong style={{ color: '#b91c1c' }}>{p.stock === 0 ? 'Esgotado' : `${p.stock} un.`}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, icon, accent }: { label: string; value: string; sub?: string; icon: React.ReactNode; accent?: string }) {
  return (
    <div className="admin-kpi-card">
      <div className="admin-kpi-label">
        <span>{label}</span>
        <span style={{ color: accent || 'var(--admin-muted)' }}>{icon}</span>
      </div>
      <div className="admin-kpi-value" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
      {sub && <span style={{ fontSize: '0.74rem', color: 'var(--admin-muted)' }}>{sub}</span>}
    </div>
  );
}

function CashPill({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)' }} className="tabular-nums">
      <div style={{ fontSize: '0.75rem', color: 'var(--admin-muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '4px', color: 'var(--admin-ink)' }}>R$ {value.toFixed(2)}</div>
    </div>
  );
}
