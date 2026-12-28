import { TrendingUp, ShoppingBag, AlertCircle, DollarSign, Activity, Eye, Award, PackageX } from 'lucide-react';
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
      topProducts,
      pedidosPendentes,
      totalInadimplente,
      conversionRate,
      lowStockProducts
    };
  }, [sales, customers, productsList, period, visitsCount]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ background: 'var(--gradient-espresso)', padding: '26px', borderRadius: '18px', boxShadow: 'var(--shadow-glass)', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
        <div>
          <h2 style={{ margin: '0 0 6px 0', fontSize: '1.7rem', fontFamily: 'var(--font-heading)' }}>Olá, May! 👋</h2>
          <p style={{ margin: 0, opacity: 0.9, fontSize: '0.92rem' }}>Resumo financeiro, conversão e saúde do seu estoque.</p>
        </div>
        <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} style={{ padding: '10px 15px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.12)', color: 'white', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.95rem' }}>
          <option value="hoje" style={{ color: 'black' }}>Somente Hoje</option>
          <option value="7dias" style={{ color: 'black' }}>Últimos 7 dias</option>
          <option value="15dias" style={{ color: 'black' }}>Últimos 15 dias</option>
          <option value="mes" style={{ color: 'black' }}>Este Mês</option>
          <option value="tudo" style={{ color: 'black' }}>Todo o Período</option>
        </select>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
        <DashboardCard icon={<TrendingUp />} title="Faturamento Bruto" value={`R$ ${metrics.totalFaturamento.toFixed(2)}`} color="#15803d" />
        <DashboardCard icon={<DollarSign />} title="Custo de Mercadoria" value={`R$ ${metrics.totalCost.toFixed(2)}`} color="#b91c1c" />
        <DashboardCard icon={<Activity />} title="Lucro Líquido" value={`R$ ${metrics.liquidProfit.toFixed(2)}`} color="#1d4ed8" />
        <DashboardCard icon={<Award />} title="Ticket Médio" value={`R$ ${metrics.ticketMedio.toFixed(2)}`} color="#7c3aed" />
        <DashboardCard icon={<Eye />} title="Visitas na Vitrine" value={`${visitsCount} (${metrics.conversionRate.toFixed(1)}% conv.)`} color="#0f766e" />
        <DashboardCard icon={<ShoppingBag />} title="Pedidos Pendentes" value={metrics.pedidosPendentes} color="#d97706" />
        <DashboardCard icon={<AlertCircle />} title="A Receber (Fiado)" value={`R$ ${metrics.totalInadimplente.toFixed(2)}`} color="#dc2626" />
      </div>

      <div style={{ background: '#fff', padding: '20px', borderRadius: '16px', boxShadow: 'var(--shadow-card)' }}>
        <h3 style={{ margin: '0 0 15px 0' }}>Detalhamento do Caixa ({period === 'hoje' ? 'Hoje' : 'Período Selecionado'})</h3>
        <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
          <CashCard title="Cartão / Link" amount={metrics.faturamentoCartao} bg="#e3f2fd" color="#1565c0" />
          <CashCard title="Pix" amount={metrics.faturamentoPix} bg="#e0f2f1" color="#00695c" />
          <CashCard title="Dinheiro" amount={metrics.faturamentoDinheiro} bg="#fff3e0" color="#ef6c00" />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
        {/* Curva ABC - Top 5 Produtos */}
        <div style={{ background: '#fff', padding: '20px', borderRadius: '16px', boxShadow: 'var(--shadow-card)' }}>
          <h3 style={{ margin: '0 0 14px 0', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.05rem' }}>
            <Award size={18} color="#8b642b" /> Top 5 Mais Vendidos (Curva ABC)
          </h3>
          {metrics.topProducts.length === 0 ? (
            <p style={{ color: '#777', fontSize: '0.9rem' }}>Sem vendas concluídas neste período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {metrics.topProducts.map((p, i) => (
                <div key={p.name + i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#fdf8fa', borderRadius: '10px' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                    {i + 1}. {p.name} <span style={{ color: '#666', fontWeight: 400 }}>({p.qty}x)</span>
                  </span>
                  <strong style={{ color: 'var(--color-espresso)' }}>R$ {p.revenue.toFixed(2)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Alerta de Estoque Baixo */}
        <div style={{ background: '#fff', padding: '20px', borderRadius: '16px', boxShadow: 'var(--shadow-card)' }}>
          <h3 style={{ margin: '0 0 14px 0', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.05rem', color: '#991b1b' }}>
            <PackageX size={18} /> Estoque Crítico ({metrics.lowStockProducts.length})
          </h3>
          {metrics.lowStockProducts.length === 0 ? (
            <p style={{ color: '#15803d', fontSize: '0.9rem', fontWeight: 600 }}>Tudo certo! Nenhum produto com estoque crítico.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
              {metrics.lowStockProducts.slice(0, 8).map((p) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: '#fef2f2', borderRadius: '10px', fontSize: '0.86rem' }}>
                  <span style={{ fontWeight: 600 }}>{p.name}</span>
                  <strong style={{ color: '#b91c1c' }}>{p.stock === 0 ? 'ESGOTADO' : `${p.stock} un.`}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DashboardCard({ icon, title, value, color }: { icon: React.ReactNode; title: string; value: string | number; color: string }) {
  return (
    <div style={{ background: '#fff', padding: '18px', borderRadius: '16px', boxShadow: 'var(--shadow-card)', display: 'flex', alignItems: 'center', gap: '14px' }}>
      <div style={{ background: `${color}18`, color, padding: '13px', borderRadius: '12px', display: 'flex' }}>
        {icon}
      </div>
      <div>
        <p style={{ margin: 0, color: '#666', fontSize: '0.82rem' }}>{title}</p>
        <h3 style={{ margin: '4px 0 0 0', fontSize: '1.22rem', color: '#222' }}>{value}</h3>
      </div>
    </div>
  );
}

function CashCard({ title, amount, bg, color }: { title: string; amount: number; bg: string; color: string }) {
  return (
    <div style={{ flex: '1 1 150px', background: bg, padding: '20px', borderRadius: '12px', textAlign: 'center' }}>
      <p style={{ margin: 0, color, fontWeight: 'bold' }}>{title}</p>
      <h2 style={{ margin: '10px 0 0 0', color }}>R$ {amount.toFixed(2)}</h2>
    </div>
  );
}
