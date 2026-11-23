#include <iostream>
#include <string>
#include <memory>
#include "parser.h"
#include "fcfs.h"
#include "queue_scheduler.h"
#include "priority.h"
#include "lottery.h"

int main(int argc, char* argv[]) {
    if (argc > 1) {
        std::string arg = argv[1];
        if (arg == "--help" || arg == "-h") {
            std::cout << "CPU Scheduling Algorithms (Modular C++ Edition)\n";
            std::cout << "Supported Schedulers: FCFS, Priority (Aging), Queue (Round Robin), Lottery\n";
            std::cout << "Usage:\n";
            std::cout << "  ./scheduler < input.txt\n";
            return 0;
        }
    }

    ParseResult parsed = Parser::parse_from_cin();
    if (parsed.process_count == 0) {
        return 0;
    }

    for (const auto& algo_pair : parsed.algorithms) {
        char algo_id = algo_pair.first;
        int quantum = algo_pair.second;
        std::unique_ptr<Scheduler> scheduler = nullptr;

        switch (algo_id) {
            case '1':
                scheduler = std::make_unique<FCFSScheduler>(parsed.last_instant, parsed.processes);
                break;
            case '2':
                scheduler = std::make_unique<QueueScheduler>(parsed.last_instant, parsed.processes, quantum);
                break;
            case '8':
                scheduler = std::make_unique<PriorityScheduler>(parsed.last_instant, parsed.processes, quantum);
                break;
            case '9':
                scheduler = std::make_unique<LotteryScheduler>(parsed.last_instant, parsed.processes, quantum);
                break;
            default:
                std::cerr << "Unknown algorithm ID: " << algo_id << "\n";
                continue;
        }

        scheduler->execute();
        if (parsed.operation == "trace") {
            scheduler->print_timeline();
        } else if (parsed.operation == "stats") {
            scheduler->print_stats();
        }
        std::cout << "\n";
    }

    return 0;
}
