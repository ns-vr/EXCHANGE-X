// EXCHANGE-X Reference Matching Engine (C++20)
// Price-Time Priority (FIFO) Continuous Double Auction Order Book
//
// Compile:
//   g++ -O3 -std=c++20 -Wall -Wextra matching_engine.cpp -o exchangex_engine
// Run:
//   ./exchangex_engine

#include <chrono>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <list>
#include <map>
#include <string>
#include <unordered_map>
#include <vector>

namespace exchangex {

enum class Side { Buy, Sell };
enum class OrderType { Limit, Market };

struct Order {
  std::string order_id;
  std::string participant_id;
  Side side;
  OrderType type;
  int64_t price_ticks;     // Fixed-point integer ticks (e.g., 1 tick = $0.01)
  int64_t quantity;
  int64_t remaining;
  uint64_t sequence;
  int64_t timestamp_ns;
};

struct Trade {
  uint64_t trade_id;
  std::string buy_order_id;
  std::string sell_order_id;
  int64_t price_ticks;
  int64_t quantity;
  Side aggressor;
  double match_latency_us;
};

class OrderBook {
public:
  std::vector<Trade> submit_order(Order incoming) {
    const auto t0 = std::chrono::steady_clock::now();
    std::vector<Trade> trades;

    if (incoming.quantity <= 0 || seen_ids_.count(incoming.order_id)) {
      return trades;
    }
    if (incoming.type == OrderType::Limit && incoming.price_ticks <= 0) {
      return trades;
    }

    seen_ids_.insert(incoming.order_id);
    incoming.sequence = ++order_seq_;
    incoming.remaining = incoming.quantity;

    if (incoming.side == Side::Buy) {
      match_side(incoming, asks_, trades, t0);
    } else {
      match_side(incoming, bids_, trades, t0);
    }

    if (incoming.remaining > 0 && incoming.type == OrderType::Limit) {
      if (incoming.side == Side::Buy) {
        auto& q = bids_[incoming.price_ticks];
        q.push_back(incoming);
        index_[incoming.order_id] = {Side::Buy, incoming.price_ticks, std::prev(q.end())};
      } else {
        auto& q = asks_[incoming.price_ticks];
        q.push_back(incoming);
        index_[incoming.order_id] = {Side::Sell, incoming.price_ticks, std::prev(q.end())};
      }
    }
    return trades;
  }

  bool cancel_order(const std::string& order_id) {
    auto it = index_.find(order_id);
    if (it == index_.end()) return false;

    const auto& loc = it->second;
    if (loc.side == Side::Buy) {
      auto lvl = bids_.find(loc.price_ticks);
      if (lvl != bids_.end()) {
        lvl->second.erase(loc.it);
        if (lvl->second.empty()) bids_.erase(lvl);
      }
    } else {
      auto lvl = asks_.find(loc.price_ticks);
      if (lvl != asks_.end()) {
        lvl->second.erase(loc.it);
        if (lvl->second.empty()) asks_.erase(lvl);
      }
    }
    index_.erase(it);
    return true;
  }

  size_t open_order_count() const { return index_.size(); }

private:
  using LevelQueue = std::list<Order>;

  struct OrderLocator {
    Side side;
    int64_t price_ticks;
    LevelQueue::iterator it;
  };

  template <typename BookMap>
  void match_side(Order& incoming, BookMap& opp_book, std::vector<Trade>& trades,
                  std::chrono::steady_clock::time_point t0) {
    while (incoming.remaining > 0 && !opp_book.empty()) {
      auto best_it = opp_book.begin();
      const int64_t best_price = best_it->first;

      const bool crosses =
          incoming.type == OrderType::Market ||
          (incoming.side == Side::Buy ? incoming.price_ticks >= best_price
                                      : incoming.price_ticks <= best_price);
      if (!crosses) break;

      LevelQueue& queue = best_it->second;
      while (incoming.remaining > 0 && !queue.empty()) {
        Order& resting = queue.front(); // FIFO priority
        const int64_t fill_qty = std::min(incoming.remaining, resting.remaining);

        incoming.remaining -= fill_qty;
        resting.remaining -= fill_qty;

        const auto t1 = std::chrono::steady_clock::now();
        const double latency_us =
            std::chrono::duration<double, std::micro>(t1 - t0).count();

        trades.push_back(Trade{
            .trade_id = ++trade_seq_,
            .buy_order_id = incoming.side == Side::Buy ? incoming.order_id : resting.order_id,
            .sell_order_id = incoming.side == Side::Sell ? incoming.order_id : resting.order_id,
            .price_ticks = resting.price_ticks,
            .quantity = fill_qty,
            .aggressor = incoming.side,
            .match_latency_us = latency_us,
        });

        if (resting.remaining == 0) {
          index_.erase(resting.order_id);
          queue.pop_front();
        }
      }

      if (queue.empty()) opp_book.erase(best_it);
    }
  }

  std::map<int64_t, LevelQueue, std::greater<int64_t>> bids_;
  std::map<int64_t, LevelQueue, std::less<int64_t>> asks_;
  std::unordered_map<std::string, OrderLocator> index_;
  std::unordered_map<std::string, bool> seen_ids_;
  uint64_t order_seq_ = 0;
  uint64_t trade_seq_ = 0;
};

} // namespace exchangex

int main() {
  exchangex::OrderBook book;
  book.submit_order({"ORD-1", "MM-01", exchangex::Side::Sell, exchangex::OrderType::Limit, 18455, 120, 120, 0, 0});
  book.submit_order({"ORD-2", "MM-02", exchangex::Side::Sell, exchangex::OrderType::Limit, 18460, 200, 200, 0, 0});
  auto fills = book.submit_order({"ORD-3", "PT-01", exchangex::Side::Buy, exchangex::OrderType::Limit, 18460, 150, 150, 0, 0});

  for (const auto& t : fills) {
    std::cout << "TRADE #" << t.trade_id << " qty=" << t.quantity
              << " px=" << std::fixed << std::setprecision(2) << (t.price_ticks / 100.0)
              << " latency=" << t.match_latency_us << "us\n";
  }
  std::cout << "Resting orders: " << book.open_order_count() << "\n";
  return 0;
}
