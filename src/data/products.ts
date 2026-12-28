export interface Product {
  id: string;
  name: string;
  price: number;
  image: string;
  description: string;
  category?: string;
  brand?: string;
  expiryDate?: string;
  batchCode?: string;
  barcode?: string;
  stock?: number;
  cost?: number;
  isPromotion?: boolean;
  promotionalPrice?: number;
  promoPaymentMethod?: 'all' | 'pix_only';
  isFeatured?: boolean;
}

export const products: Product[] = [
  { id: "1", name: "Produto 1", price: 25.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.22 (1).jpeg", description: "Descrição do produto" },
  { id: "2", name: "Produto 2", price: 35.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.22 (2).jpeg", description: "Descrição do produto" },
  { id: "3", name: "Produto 3", price: 15.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.22 (3).jpeg", description: "Descrição do produto" },
  { id: "4", name: "Produto 4", price: 45.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.22 (4).jpeg", description: "Descrição do produto" },
  { id: "5", name: "Produto 5", price: 20.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.22.jpeg", description: "Descrição do produto" },
  { id: "6", name: "Produto 6", price: 30.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.23 (1).jpeg", description: "Descrição do produto" },
  { id: "7", name: "Produto 7", price: 25.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.23 (2).jpeg", description: "Descrição do produto" },
  { id: "8", name: "Produto 8", price: 50.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.23 (3).jpeg", description: "Descrição do produto" },
  { id: "9", name: "Produto 9", price: 10.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.23.jpeg", description: "Descrição do produto" },
  { id: "10", name: "Produto 10", price: 60.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.24 (1).jpeg", description: "Descrição do produto" },
  { id: "11", name: "Produto 11", price: 40.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.24 (2).jpeg", description: "Descrição do produto" },
  { id: "12", name: "Produto 12", price: 20.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.24.jpeg", description: "Descrição do produto" },
  { id: "13", name: "Produto 13", price: 30.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.25 (1).jpeg", description: "Descrição do produto" },
  { id: "14", name: "Produto 14", price: 25.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.25 (2).jpeg", description: "Descrição do produto" },
  { id: "15", name: "Produto 15", price: 35.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.25 (3).jpeg", description: "Descrição do produto" },
  { id: "16", name: "Produto 16", price: 15.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.25 (4).jpeg", description: "Descrição do produto" },
  { id: "17", name: "Produto 17", price: 45.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.25 (5).jpeg", description: "Descrição do produto" },
  { id: "18", name: "Produto 18", price: 50.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.25.jpeg", description: "Descrição do produto" },
  { id: "19", name: "Produto 19", price: 20.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.26 (1).jpeg", description: "Descrição do produto" },
  { id: "20", name: "Produto 20", price: 30.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.26 (2).jpeg", description: "Descrição do produto" },
  { id: "21", name: "Produto 21", price: 25.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.26 (3).jpeg", description: "Descrição do produto" },
  { id: "22", name: "Produto 22", price: 40.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.26.jpeg", description: "Descrição do produto" },
  { id: "23", name: "Produto 23", price: 15.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27 (1).jpeg", description: "Descrição do produto" },
  { id: "24", name: "Produto 24", price: 35.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27 (2).jpeg", description: "Descrição do produto" },
  { id: "25", name: "Produto 25", price: 20.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27 (3).jpeg", description: "Descrição do produto" },
  { id: "26", name: "Produto 26", price: 45.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27 (4).jpeg", description: "Descrição do produto" },
  { id: "27", name: "Produto 27", price: 25.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27 (5).jpeg", description: "Descrição do produto" },
  { id: "28", name: "Produto 28", price: 30.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27 (6).jpeg", description: "Descrição do produto" },
  { id: "29", name: "Produto 29", price: 50.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.27.jpeg", description: "Descrição do produto" },
  { id: "30", name: "Produto 30", price: 15.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.28 (1).jpeg", description: "Descrição do produto" },
  { id: "31", name: "Produto 31", price: 35.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.28 (2).jpeg", description: "Descrição do produto" },
  { id: "32", name: "Produto 32", price: 20.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.28 (3).jpeg", description: "Descrição do produto" },
  { id: "33", name: "Produto 33", price: 40.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.28 (4).jpeg", description: "Descrição do produto" },
  { id: "34", name: "Produto 34", price: 25.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.28.jpeg", description: "Descrição do produto" },
  { id: "35", name: "Produto 35", price: 30.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.29 (1).jpeg", description: "Descrição do produto" },
  { id: "36", name: "Produto 36", price: 45.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.29 (2).jpeg", description: "Descrição do produto" },
  { id: "37", name: "Produto 37", price: 15.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.29 (3).jpeg", description: "Descrição do produto" },
  { id: "38", name: "Produto 38", price: 50.00, image: "/produtos/WhatsApp Image 2026-06-04 at 13.31.29.jpeg", description: "Descrição do produto" }
];
