#include "parser.h"
#include <iostream>
#include <sstream>

static void parse_algorithms_string(const std::string& chunk, std::vector<std::pair<char, int>>& algos) {
    std::stringstream stream(chunk);
    while (stream.good()) {
        std::string temp_str;
        std::getline(stream, temp_str, ',');
        std::stringstream ss(temp_str);
        std::getline(ss, temp_str, '-');
        char algorithm_id = temp_str[0];
        std::getline(ss, temp_str, '-');
        int quantum = temp_str.size() >= 1 ? std::stoi(temp_str) : 1;
        algos.push_back(std::make_pair(algorithm_id, quantum));
    }
}

static Process parse_single_process(const std::string& line) {
    std::stringstream ss(line);
    std::string name;
    std::string token;

    std::getline(ss, name, ',');
    std::getline(ss, token, ',');
    int arrival = std::stoi(token);
    std::getline(ss, token, ',');
    int service = std::stoi(token);

    int priority = 0;
    int tickets = 100;

    if (std::getline(ss, token, ',')) {
        priority = std::stoi(token);
    }
    if (std::getline(ss, token, ',')) {
        tickets = std::stoi(token);
    }

    return Process(name, arrival, service, priority, tickets);
}

ParseResult Parser::parse_from_cin() {
    ParseResult result;
    std::string algo_chunk;
    if (!(std::cin >> result.operation >> algo_chunk >> result.last_instant >> result.process_count)) {
        return result;
    }

    parse_algorithms_string(algo_chunk, result.algorithms);

    for (int i = 0; i < result.process_count; i++) {
        std::string line;
        std::cin >> line;
        result.processes.push_back(parse_single_process(line));
    }
    return result;
}

ParseResult Parser::parse_from_string(const std::string& input) {
    ParseResult result;
    std::stringstream ss(input);
    std::string algo_chunk;
    ss >> result.operation >> algo_chunk >> result.last_instant >> result.process_count;
    parse_algorithms_string(algo_chunk, result.algorithms);

    for (int i = 0; i < result.process_count; i++) {
        std::string line;
        ss >> line;
        result.processes.push_back(parse_single_process(line));
    }
    return result;
}
